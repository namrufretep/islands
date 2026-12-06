import {encodeFunctionData,decodeEventLog,parseAbi,zeroAddress,isAddress} from 'viem';
import {assertFlexibleWallet,flexiblePendingKey} from './flexible-transactions.js';
import {readRecovery,recoveryAbi,assertRecoveryDeployment} from './flexible-recovery.js';

const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const hash=v=>typeof v==='string'&&/^0x[0-9a-f]{64}$/i.test(v);
const idOk=v=>typeof v==='string'&&/^0x(?:[0-9a-f]{2}){1,4096}$/i.test(v);
const eventAbi=parseAbi([
 'event RandomMintAllocated(uint256 indexed drawId,uint256 indexed tokenId)',
 'event RandomMintClaimed(uint256 indexed drawId,uint256 indexed tokenId)',
 'event PaidMint(uint256 indexed tokenId,address indexed payer,address indexed recipient,address paymentToken,uint256 price,address payout)',
 'event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)'
]);
export async function supportsAtomicRecovery(wallet){
 try{
  const c=await wallet.provider.request({method:'wallet_getCapabilities',params:[wallet.address,['0x2105']]});
  // Never request an EIP-7702 account upgrade.
  return c?.['0x2105']?.atomic?.status==='supported';
 }catch{return false;}
}
export function batchRecoveryPlan(s,collection,account){
 if(!isAddress(collection)||!isAddress(account)||!s.actions.allocate||!s.actions.own||s.id!==s.head||s.draw?.id!==s.id||!s.draw.ready||!same(s.draw.payer,account)||!same(s.draw.recipient,account)||!isAddress(s.draw.paymentToken)||s.draw.price<=0n)throw Error('Reviewed ready request required');
 return {drawId:String(s.id),payer:account,recipient:s.draw.recipient,paymentToken:s.draw.paymentToken,price:String(s.draw.price),calls:[
  {to:collection,value:'0x0',data:encodeFunctionData({abi:recoveryAbi,functionName:'allocateRandomMint',args:[s.id]})},
  {to:collection,value:'0x0',data:encodeFunctionData({abi:recoveryAbi,functionName:'claimRandomMint',args:[s.id,zeroAddress]})}
 ]};
}
export function verifyBatchEvents(logs,record,collection){
 const events=logs.filter(l=>same(l.address,collection)).flatMap(l=>{try{return [decodeEventLog({abi:eventAbi,data:l.data,topics:l.topics})];}catch{return [];}});
 const id=BigInt(record.drawId);
 const a=events.filter(e=>e.eventName==='RandomMintAllocated'&&e.args.drawId===id);
 const c=events.filter(e=>e.eventName==='RandomMintClaimed'&&e.args.drawId===id);
 if(a.length!==1||c.length!==1||a[0].args.tokenId<=0n||a[0].args.tokenId!==c[0].args.tokenId||events.indexOf(a[0])>=events.indexOf(c[0]))throw Error('Matching allocation and claim events required');
 const tokenId=a[0].args.tokenId;
 if(!events.some(e=>e.eventName==='PaidMint'&&e.args.tokenId===tokenId&&same(e.args.payer,record.payer)&&same(e.args.recipient,record.recipient)&&same(e.args.paymentToken,record.paymentToken)&&e.args.price===BigInt(record.price)))throw Error('Original paid mint event missing');
 if(!events.some(e=>e.eventName==='Transfer'&&e.args.tokenId===tokenId&&same(e.args.from,zeroAddress)&&same(e.args.to,record.recipient)))throw Error('Original recipient mint transfer missing');
 return tokenId;
}
export function readBatchRecord(storage,collection,account){
 const record=JSON.parse(storage.getItem(flexiblePendingKey(collection,account))||'null');
 return record?.action==='atomic-recovery'?record:null;
}
// One explicit confirmation, no new payment or approval. Keep the same persistent checkout lock.
export async function submitAtomicRecovery({client,config,wallet,getWallet,storage,locks,reviewed,newId=()=> '0x'+Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('')}){
 if(!(config.transactions||config.recoveryTransactions)||!locks?.request||!storage)throw Error('Recovery unavailable');
 const key=flexiblePendingKey(config.collection,wallet.address);
 return locks.request(key,{ifAvailable:true},async lock=>{
  if(!lock||storage.getItem(key))throw Error('Previous transaction unresolved. Do not retry.');
  await assertFlexibleWallet(wallet,getWallet);
  if(!await supportsAtomicRecovery(wallet))throw Error('Atomic calls not supported. Use individual steps.');
  const fresh=await readRecovery(client,config,wallet.address,reviewed.drawId);
  const plan=batchRecoveryPlan(fresh,config.collection,wallet.address);
  if(JSON.stringify(plan)!==JSON.stringify(reviewed))throw Error('Original request changed. Refresh.');
  // The second call requires allocation; its independent simulation would fail.
  // Simulate the first call here; the wallet handles simulation of the complete atomic sequence.
  await client.call({account:wallet.address,to:config.collection,data:plan.calls[0].data,value:0n});
  await assertFlexibleWallet(wallet,getWallet);
  const batchId=newId();if(!idOk(batchId))throw Error('Invalid batch ID');
  const record={...plan,action:'atomic-recovery',state:'unknown',batchId};
  storage.setItem(key,JSON.stringify(record));
  let response;
  try{response=await wallet.provider.request({method:'wallet_sendCalls',params:[{version:'2.0.0',id:batchId,from:wallet.address,chainId:'0x2105',atomicRequired:true,calls:plan.calls}]});}
  catch(e){if(Number(e?.code)===4001)storage.removeItem(key);throw e;}
  if(!idOk(response?.id)||!same(response.id,batchId))throw Error('Uncertain batch submission; check wallet status, do not retry.');
  storage.setItem(key,JSON.stringify({...record,state:'submitted'}));
  return batchId;
 });
}
// Read-only check, including after reload. Never automatically resubmit an uncertain batch.
export async function checkAtomicRecovery({client,config,wallet,getWallet,storage,locks}){
 if(!locks?.request||!storage)throw Error('Safe locking unavailable');
 const key=flexiblePendingKey(config.collection,wallet.address);
 return locks.request(key,{ifAvailable:true},async lock=>{
  if(!lock)throw Error('Another transaction check is running');
  await assertFlexibleWallet(wallet,getWallet);
  const raw=storage.getItem(key),r=JSON.parse(raw||'null');
  if(r?.action!=='atomic-recovery'||!idOk(r.batchId)||!same(r.payer,wallet.address)||!same(r.recipient,wallet.address)||!config.assets.some(a=>same(a.address,r.paymentToken)))throw Error('No matching batch');
  const s=await wallet.provider.request({method:'wallet_getCallsStatus',params:[r.batchId]});
  if(!same(s?.id,r.batchId)||s.chainId!=='0x2105'||s.atomic!==true)throw Error('Batch status identity or atomicity not confirmed. Do not retry.');
  if(s.status===100)return {kind:'pending'};
  if(s.status===400||s.status===500){
   // A definite terminal failure can return to the manual path only if the
   // original paid draw is still ready and unchanged on Base.
   const fresh=await readRecovery(client,config,wallet.address,r.drawId);
   const p=batchRecoveryPlan(fresh,config.collection,wallet.address);
   if(p.price!==r.price||!same(p.paymentToken,r.paymentToken)||JSON.stringify(p.calls)!==JSON.stringify(r.calls))throw Error('Request changed. Do not retry.');
   await assertFlexibleWallet(wallet,getWallet);
   if(storage.getItem(key)!==raw)throw Error('Pending record changed');
   storage.removeItem(key);return {kind:'failed'};
  }
  if(s.status!==200||!Array.isArray(s.receipts)||!s.receipts.length||s.receipts.length>8||s.receipts.some(x=>x.status!=='0x1'||!hash(x.transactionHash)||!hash(x.blockHash)))throw Error('Batch outcome unconfirmed. Do not retry.');
  const receipts=[];
  for(const item of s.receipts){
   if(receipts.some(x=>same(x.transactionHash,item.transactionHash)))continue;
   const receipt=await client.waitForTransactionReceipt({hash:item.transactionHash,confirmations:2,timeout:30000});
   if(receipt.status!=='success'||!same(receipt.transactionHash,item.transactionHash)||!same(receipt.blockHash,item.blockHash)||!same((await client.getBlock({blockNumber:receipt.blockNumber})).hash,receipt.blockHash))throw Error('Base receipt not confirmed');
   await assertRecoveryDeployment(client,config,receipt.blockNumber);
   receipts.push(receipt);
  }
  const tokenId=verifyBatchEvents(receipts.flatMap(x=>x.logs),r,config.collection);
  await assertFlexibleWallet(wallet,getWallet);
  if(storage.getItem(key)!==raw)throw Error('Pending record changed');
  storage.removeItem(key);return {kind:'confirmed',tokenId,hash:receipts.at(-1).transactionHash};
 });
}
