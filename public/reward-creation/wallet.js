import {OWNER,CREATION,verifyRewardManifest} from './verify.js';
export const NONCE=18392n;
export const LOCK_KEY='islands-reward-creation:'+CREATION;
const nonceHex='0x'+NONCE.toString(16);
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const uint=x=>{if(typeof x!=='string'||!/^0x[0-9a-f]+$/i.test(x))throw Error('Malformed RPC value');return BigInt(x);};
// Bound read-only calls, never time out or automatically repeat a transaction request.
export async function withDeadline(operation,label,ms=12000){
 let timer;
 try{return await Promise.race([Promise.resolve().then(operation),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label+' timed out. Check MetaMask and retry the read-only check.')),ms);})]);}
 finally{clearTimeout(timer);}
}
export async function connectRewardWallet(request,progress=()=>{}){
 progress('1/5 · Reading connected MetaMask account…');
 let accounts=await withDeadline(()=>request({method:'eth_accounts'}),'MetaMask account read');
 if(!Array.isArray(accounts)||accounts.length===0){
  progress('1/5 · Open the MetaMask connection confirmation…');
  accounts=await withDeadline(()=>request({method:'eth_requestAccounts'}),'MetaMask connection confirmation',30000);
 }
 if(!same(accounts?.[0],OWNER))throw Error('Select the creator wallet in MetaMask.');
 return accounts;
}
export async function assertIdentity(request){
 if(!same((await request({method:'eth_accounts'}))?.[0],OWNER))throw Error('Select the creator wallet.');
 if(uint(await request({method:'eth_chainId'}))!==8453n)throw Error('Select Base Mainnet in MetaMask.');
}
export async function assertNonce(wallet,rpcs){
 if(rpcs.length!==2)throw Error('Two public RPCs required.');
 const endpoints=[wallet,...rpcs];
 await Promise.all(endpoints.map(async request=>{
  if(uint(await request({method:'eth_chainId'}))!==8453n)throw Error('Wrong network.');
  for(const tag of ['latest','pending']){
   const n=uint(await request({method:'eth_getTransactionCount',params:[OWNER,tag]}));
   if(n!==NONCE)throw Error('Wallet nonce changed; stop and reconcile before any deployment.');
  }
 }));
}
export async function prepareRewardCreation({raw,sha,wallet,rpcs,lock,progress=()=>{}}){
 if(lock.read())throw Error('Previous attempt recorded. Do not retry until receipt and wallet history are reconciled.');
 const verified=await verifyRewardManifest(raw,sha);
 progress('2/5 · Checking creator account and Base Mainnet…');
 await assertIdentity(wallet);
 progress('3/5 · Checking latest and pending nonces on wallet and two Base RPCs…');
 await assertNonce(wallet,rpcs);
 const tx=Object.freeze({from:OWNER,data:verified.data,value:'0x0',nonce:nonceHex});
 progress('4/5 · Simulating creation on two Base RPCs…');
 const estimates=await Promise.all(rpcs.map(request=>request({method:'eth_estimateGas',params:[tx]}).then(uint)));
 const gas=estimates.reduce((a,b)=>a>b?a:b);
 if(estimates.some(x=>x===0n))throw Error('Invalid gas estimate.');
 progress('5/5 · Reading network fee and creator ETH balance on both RPCs…');
 const prices=await Promise.all(rpcs.map(request=>request({method:'eth_gasPrice'}).then(uint)));
 const balances=await Promise.all(rpcs.map(request=>request({method:'eth_getBalance',params:[OWNER,'latest']}).then(uint)));
 const price=prices.reduce((a,b)=>a>b?a:b);
 const balance=balances.reduce((a,b)=>a<b?a:b);
 if(prices.some(x=>x===0n))throw Error('Invalid network gas price.');
 if(!gas||!price||balance<=gas*price)throw Error('Insufficient ETH for estimated execution fee; L1 fees are additional.');
 return {tx,gas,price,balance};
}
export async function requestRewardCreation({raw,sha,wallet,rpcs,lock,confirmed,progress=()=>{}}){
 if(confirmed!==true)throw Error('Explicit confirmation required.');
 const p=await prepareRewardCreation({raw,sha,wallet,rpcs,lock,progress});
 progress('Final account and nonce recheck…');
 await assertIdentity(wallet);await assertNonce(wallet,rpcs);
 if(lock.read())throw Error('Previous attempt recorded.');
 lock.write({status:'wallet_request_pending',nonce:NONCE.toString(),createdAt:new Date().toISOString()});
 try{
  progress('Review the single creation request in MetaMask. Do not retry if the outcome is unclear.');
  const hash=await wallet({method:'eth_sendTransaction',params:[p.tx]});
  if(!/^0x[0-9a-f]{64}$/i.test(hash))throw Error('Unknown transaction result. Do not retry.');
  lock.write({status:'submitted',nonce:NONCE.toString(),hash});
  return hash;
 }catch(e){if(Number(e?.code)===4001)lock.clear();throw e;}
}
