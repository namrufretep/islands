import {paidBatchAttribution} from './builder-attribution.js';
import {decodeFunctionResult,decodeEventLog,parseAbi,toHex,zeroAddress} from 'viem';
import {supportsAtomicRecovery} from './atomic-recovery.js';
import {assertFlexibleWallet,flexiblePendingKey,verifyFlexibleReceipt} from './flexible-transactions.js';
import {readFlexibleSnapshot,planFlexibleCheckout,flexibleTokenAbi} from './flexible-browser-checkout.js';
import {assertRecoveryDeployment} from './flexible-recovery.js';

const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const hash=v=>typeof v==='string'&&/^0x[0-9a-f]{64}$/i.test(v);
const idOk=v=>typeof v==='string'&&/^0x(?:[0-9a-f]{2}){1,4096}$/i.test(v);
const events=parseAbi(['event Approval(address indexed owner,address indexed spender,uint256 value)','event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)']);

// Initial preview intentionally limited to full-price purchases with zero allowance.
// Discounted quotes, nonmatching allowances and unsupported wallets retain the existing checkout.
export function planAtomicCheckout(s){
 if(s.allowance!==0n)throw Error('Combined checkout requires zero initial allowance');
 const a=planFlexibleCheckout(s),m=planFlexibleCheckout({...s,allowance:a.price});
 if(a.action!=='approve'||m.action!=='mint'||!same(a.to,s.asset.address)||!same(m.to,s.collection)||a.value!==0n)throw Error('Unexpected checkout plan');
 return {payer:s.account,collection:s.collection,paymentToken:s.asset.address,price:String(a.price),mode:s.selection.mode,
  tokenId:s.selection.mode==='direct'?String(s.selection.tokenId):null,region:s.selection.mode==='direct'?null:s.selection.region,
  calls:[{to:a.to,value:'0x0',data:a.data},{to:m.to,value:toHex(m.value),data:m.data}]};
}
export function readAtomicCheckoutRecord(storage,collection,account){
 const record=JSON.parse(storage.getItem(flexiblePendingKey(collection,account))||'null');
 return record?.action==='atomic-checkout'?record:null;
}
export function verifyAtomicCheckoutReceipt(receipt,r){
 if(receipt.status!=='success')throw Error('Batch receipt not successful');
 const has=(address,eventName,match)=>receipt.logs.filter(l=>same(l.address,address)).some(l=>{try{const e=decodeEventLog({abi:events,data:l.data,topics:l.topics});return e.eventName===eventName&&match(e.args);}catch{return false;}});
 if(!has(r.paymentToken,'Approval',a=>same(a.owner,r.payer)&&same(a.spender,r.collection)&&a.value===BigInt(r.price)))throw Error('Exact approval event missing');
 const selection=r.mode==='direct'?{mode:'direct',tokenId:BigInt(r.tokenId)}:{mode:r.mode,region:r.region};
 // Batch outer sender/target may be a smart wallet or bundler. Bind identity to
 // the actual collection events, not the unrelated outer transaction envelope.
 const result=verifyFlexibleReceipt({...receipt,from:r.payer,to:r.collection},{account:r.payer,collection:r.collection,selection,asset:{address:r.paymentToken}},{action:'mint',to:r.collection,price:BigInt(r.price)});
 if(result.kind==='mint'&&!has(r.collection,'Transfer',a=>same(a.from,zeroAddress)&&same(a.to,r.payer)&&a.tokenId===result.tokenId))throw Error('Mint transfer missing');
 return result;
}
export async function submitAtomicCheckout({client,config,wallet,getWallet,storage,locks,selection,paymentToken,reviewed,newId=()=> '0x'+Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('')}){
 if(!(config.transactions||config.checkoutTransactions)||!locks?.request||!storage)throw Error('Checkout unavailable');
 const k=flexiblePendingKey(config.collection,wallet.address);
 return locks.request(k,{ifAvailable:true},async lock=>{
  if(!lock||storage.getItem(k))throw Error('Previous transaction unresolved. Do not retry.');
  await assertFlexibleWallet(wallet,getWallet);
  if(!await supportsAtomicRecovery(wallet))throw Error('Atomic calls not supported. Use individual steps.');
  const s=await readFlexibleSnapshot(client,{config,account:wallet.address,selection,paymentToken});
  const p=planAtomicCheckout(s);
  if(JSON.stringify(p)!==JSON.stringify(reviewed))throw Error('Price, selection, allowance or fee changed. Review again.');
  const a=await client.call({account:wallet.address,to:p.calls[0].to,data:p.calls[0].data,value:0n});
  if(!a.data||decodeFunctionResult({abi:flexibleTokenAbi,functionName:'approve',data:a.data})!==true)throw Error('Token approval simulation failed');
  // The mint needs the first call's allowance. The wallet simulates the atomic batch.
  const balance=await client.getBalance({address:wallet.address});
  if(balance<=BigInt(p.calls[1].value))throw Error('Insufficient ETH for randomness fee and gas');
  await assertFlexibleWallet(wallet,getWallet);
  const batchId=newId();if(!idOk(batchId))throw Error('Invalid batch ID');
  const r={...p,action:'atomic-checkout',state:'unknown',batchId};
  storage.setItem(k,JSON.stringify(r));
  let response;
  try{response=await wallet.provider.request({method:'wallet_sendCalls',params:[{version:'2.0.0',id:batchId,from:wallet.address,chainId:'0x2105',atomicRequired:true,calls:p.calls,...paidBatchAttribution(config)}]});}
  catch(e){if(Number(e?.code)===4001)storage.removeItem(k);throw e;}
  if(!idOk(response?.id)||!same(response.id,batchId))throw Error('Uncertain batch submission; do not retry.');
  storage.setItem(k,JSON.stringify({...r,state:'submitted'}));return batchId;
 });
}
export async function checkAtomicCheckout({client,config,wallet,getWallet,storage,locks}){
 if(!locks?.request||!storage)throw Error('Safe locking unavailable');
 const k=flexiblePendingKey(config.collection,wallet.address);
 return locks.request(k,{ifAvailable:true},async lock=>{
  if(!lock)throw Error('Transaction check already running');
  await assertFlexibleWallet(wallet,getWallet);
  const raw=storage.getItem(k),r=JSON.parse(raw||'null');
  if(r?.action!=='atomic-checkout'||!idOk(r.batchId)||!same(r.payer,wallet.address)||!same(r.collection,config.collection)||!config.assets.some(a=>same(a.address,r.paymentToken)))throw Error('No matching checkout batch');
  const s=await wallet.provider.request({method:'wallet_getCallsStatus',params:[r.batchId]});
  if(!same(s?.id,r.batchId)||s.chainId!=='0x2105'||s.atomic!==true)throw Error('Batch identity or atomicity not confirmed. Do not retry.');
  if(s.status===100)return {kind:'pending'};
  // First preview only accepts one canonical transaction containing both calls.
  // Any failure, unknown status, or multiple transactions remains locked for review.
  if(s.status!==200||!Array.isArray(s.receipts)||!s.receipts.length||s.receipts.some(x=>x.status!=='0x1'||!hash(x.transactionHash)||!hash(x.blockHash)||!same(x.transactionHash,s.receipts[0].transactionHash)||!same(x.blockHash,s.receipts[0].blockHash)))throw Error('Combined checkout not confirmed. Inspect wallet before retrying.');
  const item=s.receipts[0],receipt=await client.waitForTransactionReceipt({hash:item.transactionHash,confirmations:2,timeout:30000});
  if(!same(receipt.transactionHash,item.transactionHash)||!same(receipt.blockHash,item.blockHash)||!same((await client.getBlock({blockNumber:receipt.blockNumber})).hash,receipt.blockHash))throw Error('Base receipt not confirmed');
  await assertRecoveryDeployment(client,config,receipt.blockNumber);
  const result=verifyAtomicCheckoutReceipt(receipt,r);
  await assertFlexibleWallet(wallet,getWallet);
  if(storage.getItem(k)!==raw)throw Error('Pending record changed');
  storage.removeItem(k);return {...result,hash:receipt.transactionHash};
 });
}
