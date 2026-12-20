import {paidMintCalldata} from './builder-attribution.js';
import {decodeFunctionResult,decodeEventLog,decodeFunctionData,parseAbi,keccak256,formatUnits,toHex} from 'viem';
import {assertRecoveryDeployment} from './flexible-recovery.js';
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
 const checkIdentity=()=>{
  const current=getWallet();
  if(!wallet.provider||wallet.provider!==current.provider||!same(wallet.address,current.address))throw Error('Wallet changed. Review again.');
 };
 checkIdentity();
 const [chain,accounts]=await Promise.all([wallet.provider.request({method:'eth_chainId'}),wallet.provider.request({method:'eth_accounts'})]);
 checkIdentity();
 if(!same(accounts?.[0],wallet.address))throw Error('Wallet account changed. Connect the original wallet and review again.');
 if(BigInt(chain)!==8453n)throw Error('Wallet is not on Base. Review price again to switch to Base mainnet.');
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
export async function executeFlexiblePlan({client,receiptClients=[client],config,wallet,getWallet,selection,paymentToken,reviewed,payload,storage,locks,onStatus=()=>{},onHash=()=>{}}){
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
  const data=paidMintCalldata(config,p);
  const tx={account:s.account,to:p.to,data,value:p.value};
  onStatus('Simulating '+p.action+' on Base. No transaction sent yet.');
  let simulation;try{simulation=await client.call(tx);}catch(e){throw Error('Preflight failed; no wallet transaction requested: '+(e.shortMessage||e.message),{cause:e});}
  if(p.action!=='mint'&&(!simulation.data||decodeFunctionResult({abi:flexibleTokenAbi,functionName:'approve',data:simulation.data})!==true))throw Error('Token approval simulation failed');
  const [gas,gasPrice,balance]=await Promise.all([client.estimateGas(tx),client.getGasPrice(),client.getBalance({address:s.account})]);
  if(balance<=p.value+gas*gasPrice)throw Error('Insufficient ETH for estimated execution and randomness fee; L1 fees may be additional');
  onStatus('Estimated execution gas: '+formatUnits(gas*gasPrice,18)+' ETH; L1 data fees may be additional. Confirm in your wallet.');
  await assertFlexibleWallet(wallet,getWallet);
  const submission={state:'unknown',to:p.to,dataHash:keccak256(data),value:String(p.value),action:p.action,requestedAt:Date.now(),blockNumber:String(s.blockNumber)};
  storage.setItem(key,JSON.stringify(submission));
  let txHash;
  try{txHash=await wallet.provider.request({method:'eth_sendTransaction',params:[{chainId:'0x2105',from:s.account,to:p.to,data,value:toHex(p.value)}]});}
  catch(e){if(Number(e?.code)===4001){storage.removeItem(key);throw Error('Wallet confirmation cancelled.');}try{storage.setItem(key,JSON.stringify({...submission,rpcCode:Number.isSafeInteger(Number(e?.code))?Number(e.code):null}));}catch{}
   throw Error('Wallet submission status unknown ('+(e?.code??'no code')+'): '+(e.shortMessage||e.message),{cause:e});}
  if(!hash(txHash))throw Error('Unknown wallet submission. Do not retry.');
  storage.setItem(key,JSON.stringify({...submission,state:'submitted',hash:txHash}));
  onHash(txHash);onStatus('Submitted on Base; awaiting receipt.');
  let receipt,actual;try{({receipt,actual}=await Promise.any(receiptClients.map(async c=>({receipt:await c.waitForTransactionReceipt({hash:txHash,confirmations:2,timeout:60000}),actual:await c.getTransaction({hash:txHash})}))));}catch(e){throw Error('Transaction submitted; receipt lookup incomplete. Do not send again.',{cause:e});}
  if(!same(receipt.transactionHash,txHash)||!same(actual.hash,txHash)||!same(actual.from,s.account)||!same(actual.to,p.to)||!same(actual.input,data)||actual.value!==p.value)throw Error('Transaction mismatch. Do not retry.');
  if(receipt.status==='reverted'){storage.removeItem(key);throw Error('Transaction reverted. No mint confirmed.');}
  const result=verifyFlexibleReceipt(receipt,s,p);
  if(result.kind==='allowance'){
   const allowance=await client.readContract({address:s.asset.address,abi:flexibleTokenAbi,functionName:'allowance',args:[s.account,s.collection]});
   if(allowance!==(p.action==='reset'?0n:p.price))throw Error('Allowance not as expected. Check wallet.');
  }
  storage.removeItem(key);return {...result,hash:txHash};
 });
}

export function verifyApprovalRecovery({receipt,actual,record,account,collection,assets,txHash}){
 if(!['approve','reset'].includes(record?.action)||!hash(txHash)||!same(record.hash,txHash)||record.state!=='submitted'||record.value!=='0'||!assets.some(a=>same(a.address,record.to)))throw Error('No matching submitted token approval');
 if(!same(receipt.transactionHash,txHash)||!same(actual.hash,txHash)||!same(actual.from,account)||!same(receipt.from,account)||!same(actual.to,record.to)||!same(receipt.to,record.to)||actual.value!==0n||!same(keccak256(actual.input),record.dataHash)||receipt.status!=='success')throw Error('Approval transaction does not match local record');
 const decoded=decodeFunctionData({abi:flexibleTokenAbi,data:actual.input});if(decoded.functionName!=='approve'||!same(decoded.args[0],collection)||(record.action==='reset'?decoded.args[1]!==0n:decoded.args[1]<=0n))throw Error('Unexpected approval target or amount');return decoded.args[1];
}
// A hash supplied from wallet history can only recover an allowance operation.
 // Never infer that an uncertain paid mint failed, and never retry it here.
export function approvalRecoveryRecord(record,suppliedHash){
 if(!record||!['approve','reset'].includes(record.action))throw Error('Not an approval; purchase lock retained.');
 if(record.state==='submitted'&&hash(record.hash)){
  if(suppliedHash&&!same(suppliedHash,record.hash))throw Error('Hash differs from submitted approval');
  return record;
 }
 if(record.state!=='unknown'||record.hash||!hash(suppliedHash))throw Error('Enter the original approval transaction hash from wallet history.');
 return {...record,state:'submitted',hash:suppliedHash};
}
export async function recoverSubmittedApproval({clients,config,wallet,getWallet,storage,locks,suppliedHash}){
 if(!(config?.transactions||config?.checkoutTransactions)||!locks?.request||!storage||clients.length<2)throw Error('Approval recovery unavailable');
 const key=flexiblePendingKey(config.collection,wallet.address);
 return locks.request(key,{ifAvailable:true},async lock=>{
  if(!lock)throw Error('Transaction check already running');await assertFlexibleWallet(wallet,getWallet);
  const raw=storage.getItem(key),original=JSON.parse(raw||'null');
  const record=approvalRecoveryRecord(original,suppliedHash);
  // Approvals alone may resume at two confirmations; paid mint locks are never cleared here.
  const amount=await checkConfirmedApproval({clients,config,record,account:wallet.address});

  await assertFlexibleWallet(wallet,getWallet);if(storage.getItem(key)!==raw)throw Error('Pending record changed');
  storage.removeItem(key);return amount;
 });
}

export async function checkConfirmedApproval({clients,config,record,account,verifyDeployment=assertRecoveryDeployment}){
 if(clients.length<2||new Set(clients).size<2)throw Error('Two Base RPCs required');
 const heads=await Promise.all(clients.map(c=>c.getBlock({blockTag:'latest'})));
 if(heads.some(b=>typeof b.number!=='bigint'||!hash(b.hash)))throw Error('Base head unavailable');
 const height=heads.reduce((n,b)=>b.number<n?b.number:n,heads[0].number);
 const results=await Promise.all(clients.map(async c=>{
  const snapshot=await c.getBlock({blockNumber:height});
  if(snapshot.number!==height||!hash(snapshot.hash))throw Error('Base snapshot unavailable');
  await verifyDeployment(c,config,height);
  const [receipt,actual]=await Promise.all([c.getTransactionReceipt({hash:record.hash}),c.getTransaction({hash:record.hash})]);
  const amount=verifyApprovalRecovery({receipt,actual,record,account,collection:config.collection,assets:config.assets,txHash:record.hash});
  if(record.blockNumber!==undefined&&(!/^\d+$/.test(record.blockNumber)||typeof receipt.blockNumber!=='bigint'||receipt.blockNumber<BigInt(record.blockNumber)))throw Error('Approval predates original submission');
  if(typeof receipt.blockNumber!=='bigint'||!hash(receipt.blockHash)||height<receipt.blockNumber+1n)throw Error('Waiting for two Base confirmations');
  if(actual.blockNumber!==receipt.blockNumber||!same(actual.blockHash,receipt.blockHash)||!same((await c.getBlock({blockNumber:receipt.blockNumber})).hash,receipt.blockHash))throw Error('Approval block mismatch');
  const allowance=await c.readContract({address:record.to,abi:flexibleTokenAbi,functionName:'allowance',args:[account,config.collection],blockNumber:height});
  if(allowance!==amount)throw Error('Current allowance differs from original approval; check wallet history');
  const latestAllowance=await c.readContract({address:record.to,abi:flexibleTokenAbi,functionName:'allowance',args:[account,config.collection]});
  if(latestAllowance!==amount)throw Error('Current allowance changed; check wallet history');
  if(!same((await c.getBlock({blockNumber:height})).hash,snapshot.hash)||!same((await c.getBlock({blockNumber:receipt.blockNumber})).hash,receipt.blockHash))throw Error('Base snapshot changed');
  return {amount,blockHash:receipt.blockHash,snapshotHash:snapshot.hash};
 }));
 if(results.some(r=>r.amount!==results[0].amount||!same(r.blockHash,results[0].blockHash)||!same(r.snapshotHash,results[0].snapshotHash)))throw Error('Base RPCs disagree');
 return results[0].amount;
}


// An approval-only request cannot purchase an NFT. Abandoning its local lock
// is not proof of failure; a late approval can still change allowance or cost gas.
// Never use this path for paid mint, combined checkout, or known submitted hashes.
export function hashlessApprovalAsset(record,assets){
 if(record?.state!=='unknown'||record.hash||!['approve','reset'].includes(record.action)||record.value!=='0'||!hash(record.dataHash))return null;
 return assets.find(a=>same(a.address,record.to))||null;
}
export async function reviewHashlessApproval({clients,config,wallet,getWallet,storage,locks,historyChecked,verifyDeployment=assertRecoveryDeployment}){
 if(historyChecked!==true||!(config?.transactions||config?.checkoutTransactions)||!locks?.request||!storage||clients.length<2||new Set(clients).size<2)throw Error('Check wallet history first; approval review requires two Base RPCs.');
 const key=flexiblePendingKey(config.collection,wallet.address);
 return locks.request(key,{ifAvailable:true},async lock=>{
  if(!lock)throw Error('Transaction check already running');
  await assertFlexibleWallet(wallet,getWallet);
  const raw=storage.getItem(key),record=JSON.parse(raw||'null'),asset=hashlessApprovalAsset(record,config.assets);
  if(!asset)throw Error('Only a hashless approval can be abandoned. Payment lock retained.');
  const heads=await Promise.all(clients.map(c=>c.getBlock({blockTag:'latest'})));
  if(heads.some(b=>typeof b.number!=='bigint'||!hash(b.hash)))throw Error('Base head unavailable');
  const height=heads.reduce((n,b)=>b.number<n?b.number:n,heads[0].number);
  const results=await Promise.all(clients.map(async c=>{
   const snapshot=await c.getBlock({blockNumber:height});
   if(snapshot.number!==height||!hash(snapshot.hash))throw Error('Base snapshot unavailable');
   await verifyDeployment(c,config,height);
   const request={address:asset.address,abi:flexibleTokenAbi,functionName:'allowance',args:[wallet.address,config.collection]};
   const amount=await c.readContract({...request,blockNumber:height});
   const latest=await c.readContract(request);
   if(typeof amount!=='bigint'||amount<0n||amount!==latest||!same((await c.getBlock({blockNumber:height})).hash,snapshot.hash))throw Error('Allowance or Base snapshot changed; check wallet history again.');
   return {amount,blockHash:snapshot.hash};
  }));
  if(results.some(r=>r.amount!==results[0].amount||!same(r.blockHash,results[0].blockHash)))throw Error('Base RPCs disagree; try again later.');
  await assertFlexibleWallet(wallet,getWallet);
  if(storage.getItem(key)!==raw)throw Error('Pending record changed');
  storage.removeItem(key);
  return {amount:results[0].amount,asset};
 });
}
