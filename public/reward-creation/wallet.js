import {OWNER,CREATION,verifyRewardManifest} from './verify.js';
export const NONCE=18388n;
export const LOCK_KEY='islands-reward-creation:'+CREATION;
const nonceHex='0x'+NONCE.toString(16);
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const uint=x=>{if(typeof x!=='string'||!/^0x[0-9a-f]+$/i.test(x))throw Error('Malformed RPC value');return BigInt(x);};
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
export async function prepareRewardCreation({raw,sha,wallet,rpcs,lock}){
 if(lock.read())throw Error('Previous attempt recorded. Do not retry until receipt and wallet history are reconciled.');
 const verified=await verifyRewardManifest(raw,sha);
 await assertIdentity(wallet);await assertNonce(wallet,rpcs);
 const tx=Object.freeze({from:OWNER,data:verified.data,value:'0x0',nonce:nonceHex});
 const gas=uint(await wallet({method:'eth_estimateGas',params:[tx]}));
 const price=uint(await wallet({method:'eth_gasPrice'}));
 const balance=uint(await wallet({method:'eth_getBalance',params:[OWNER,'latest']}));
 if(!gas||!price||balance<=gas*price)throw Error('Insufficient ETH for estimated execution fee; L1 fees are additional.');
 return {tx,gas,price,balance};
}
export async function requestRewardCreation({raw,sha,wallet,rpcs,lock,confirmed}){
 if(confirmed!==true)throw Error('Explicit confirmation required.');
 const p=await prepareRewardCreation({raw,sha,wallet,rpcs,lock});
 await assertIdentity(wallet);await assertNonce(wallet,rpcs);
 if(lock.read())throw Error('Previous attempt recorded.');
 lock.write({status:'wallet_request_pending',nonce:NONCE.toString(),createdAt:new Date().toISOString()});
 try{
  const hash=await wallet({method:'eth_sendTransaction',params:[p.tx]});
  if(!/^0x[0-9a-f]{64}$/i.test(hash))throw Error('Unknown transaction result. Do not retry.');
  lock.write({status:'submitted',nonce:NONCE.toString(),hash});
  return hash;
 }catch(e){if(Number(e?.code)===4001)lock.clear();throw e;}
}
