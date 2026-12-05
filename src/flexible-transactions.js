import {decodeFunctionResult,decodeEventLog,parseAbi,keccak256,formatUnits,toHex} from 'viem';
import {flexibleAbi} from './flexible-checkout.js';
import {readFlexibleSnapshot,validateFlexibleBrowserQuote,planFlexibleCheckout,flexibleTokenAbi} from './flexible-browser-checkout.js';

const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const hash=v=>typeof v==='string'&&/^0x[0-9a-f]{64}$/i.test(v);
const eventAbi=parseAbi(['event RandomMintRequested(uint256 indexed drawId,uint64 indexed sequence,address indexed payer,address paymentToken,bytes32 region,uint256 price)']);
export const flexiblePendingKey=(collection,account)=>'islands:flexible-pending:8453:'+collection.toLowerCase()+':'+account.toLowerCase();
export function assertSamePlan(old,next){
 if(old.action!==next.action||old.price!==next.price||old.value!==next.value||!same(old.to,next.to)||!same(old.data,next.data))throw Error('Price, allowance or purchase changed. Review again.');
}
export async function assertFlexibleWallet(wallet,getWallet){
 const current=getWallet();
 if(!wallet.provider||wallet.provider!==current.provider||!same(wallet.address,current.address))throw Error('Wallet changed');
 const [chain,accounts]=await Promise.all([wallet.provider.request({method:'eth_chainId'}),wallet.provider.request({method:'eth_accounts'})]);
 if(BigInt(chain)!==8453n||!same(accounts?.[0],wallet.address))throw Error('Connect the original wallet on Base');
}
export function verifyFlexibleReceipt(receipt,s,p){
 if(receipt.status!=='success')throw Error('Transaction reverted');
 if(!same(receipt.from,s.account)||!same(receipt.to,p.to))throw Error('Receipt identity mismatch');
 if(p.action!=='mint')return {kind:'allowance'};
 const events=receipt.logs.filter(l=>same(l.address,s.collection)).flatMap(l=>{try{return [decodeEventLog({abi:s.selection.mode==='direct'?flexibleAbi:eventAbi,data:l.data,topics:l.topics})];}catch{return [];}});
 if(s.selection.mode==='direct'){
  const e=events.find(e=>e.eventName==='PaidMint'&&e.args.tokenId===s.selection.tokenId&&same(e.args.payer,s.account)&&same(e.args.recipient,s.account)&&same(e.args.paymentToken,s.asset.address)&&e.args.price===p.price);
  if(!e)throw Error('Expected paid mint event missing');return {kind:'mint',tokenId:e.args.tokenId};
 }
 const e=events.find(e=>e.eventName==='RandomMintRequested'&&same(e.args.payer,s.account)&&same(e.args.paymentToken,s.asset.address)&&same(e.args.region,s.selection.region)&&e.args.price===p.price);
 if(!e)throw Error('Expected random request event missing');return {kind:'draw',drawId:e.args.drawId};
}
// Requires a user click; no silent submission. Persistent lock is retained for uncertain results.
export async function executeFlexiblePlan({client,config,wallet,getWallet,selection,paymentToken,reviewed,payload,storage,locks,onStatus=()=>{},onHash=()=>{}}){
 if(config?.ownerDirectOnly&&(selection?.mode!=='direct'||payload))throw Error('Initial release only permits full-price direct mint');
 if(config?.ownerAllModes&&!config.ownerQuotes&&payload)throw Error('Signed quotes are not enabled in the staged owner checkout');
 if(!(config?.transactions||config?.checkoutTransactions)||!locks?.request||!storage)throw Error('Transaction mode or safe browser locking unavailable');
 const key=flexiblePendingKey(config.collection,wallet.address);
 return locks.request(key,{ifAvailable:true},async lock=>{
  if(!lock||storage.getItem(key))throw Error('Previous transaction unresolved. Check wallet and BaseScan before retrying.');
  await assertFlexibleWallet(wallet,getWallet);
  const s=await readFlexibleSnapshot(client,{config,account:wallet.address,selection,paymentToken});
  const signed=payload?await validateFlexibleBrowserQuote(payload,s):null,p=planFlexibleCheckout(s,signed);
  assertSamePlan(reviewed,p);
  const tx={account:s.account,to:p.to,data:p.data,value:p.value};
  const simulation=await client.call(tx);
  if(p.action!=='mint'&&(!simulation.data||decodeFunctionResult({abi:flexibleTokenAbi,functionName:'approve',data:simulation.data})!==true))throw Error('Token approval simulation failed');
  const [gas,gasPrice,balance]=await Promise.all([client.estimateGas(tx),client.getGasPrice(),client.getBalance({address:s.account})]);
  if(balance<=p.value+gas*gasPrice)throw Error('Insufficient ETH for estimated execution and randomness fee; L1 fees may be additional');
  onStatus('Estimated execution gas: '+formatUnits(gas*gasPrice,18)+' ETH; L1 data fees may be additional. Confirm in your wallet.');
  await assertFlexibleWallet(wallet,getWallet);
  storage.setItem(key,JSON.stringify({state:'unknown',to:p.to,dataHash:keccak256(p.data),value:String(p.value),action:p.action}));
  let txHash;
  try{txHash=await wallet.provider.request({method:'eth_sendTransaction',params:[{chainId:'0x2105',from:s.account,to:p.to,data:p.data,value:toHex(p.value)}]});}
  catch(e){if(Number(e?.code)===4001)storage.removeItem(key);throw e;}
  if(!hash(txHash))throw Error('Unknown wallet submission. Do not retry.');
  storage.setItem(key,JSON.stringify({state:'submitted',hash:txHash,to:p.to,dataHash:keccak256(p.data),value:String(p.value),action:p.action}));
  onHash(txHash);onStatus('Submitted on Base; awaiting receipt.');
  const receipt=await client.waitForTransactionReceipt({hash:txHash,confirmations:2,timeout:60000});
  const actual=await client.getTransaction({hash:txHash});
  if(!same(receipt.transactionHash,txHash)||!same(actual.hash,txHash)||!same(actual.from,s.account)||!same(actual.to,p.to)||!same(actual.input,p.data)||actual.value!==p.value)throw Error('Transaction mismatch. Do not retry.');
  if(receipt.status==='reverted'){storage.removeItem(key);throw Error('Transaction reverted. No mint confirmed.');}
  const result=verifyFlexibleReceipt(receipt,s,p);
  if(result.kind==='allowance'){
   const allowance=await client.readContract({address:s.asset.address,abi:flexibleTokenAbi,functionName:'allowance',args:[s.account,s.collection]});
   if(allowance!==(p.action==='reset'?0n:p.price))throw Error('Allowance not as expected. Check wallet.');
  }
  storage.removeItem(key);return {...result,hash:txHash};
 });
}
