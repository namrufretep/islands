import {parseAbi,keccak256,stringToHex,zeroAddress,encodeFunctionData,decodeEventLog,formatUnits,decodeFunctionData} from 'viem';
import {CREATOR_ADDRESS,canonicalTokenId} from './launch-config.js';
import {OWNER_RELEASE_PIN as pin} from './flexible-owner-release.js';
import {USDC_ASSET} from './usdc-payment.js';
import {assertRecoveryDeployment} from './flexible-recovery.js';
import {assertFlexibleWallet,flexiblePendingKey} from './flexible-transactions.js';
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const hash=h=>typeof h==='string'&&/^0x[0-9a-f]{64}$/i.test(h);
export const creatorMintAbi=parseAbi(['function owner() view returns(address)','function mintOffers(uint256) view returns(bool,string)','function editions(uint256) view returns(bytes32,bytes32)','function pendingDraws() view returns(uint256)','function reservedEdition(uint256) view returns(bool)','function issue(address,uint256,string)','function ownerOf(uint256) view returns(address)','event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)','event PaidMint(uint256 indexed tokenId,address indexed payer,address indexed recipient,address paymentToken,uint256 price,address payout)']);
export function creatorMintAllowed(config,account){
 return config?.authorization==='owner-operated-all-modes'&&config.ownerAllModes===true&&same(account,CREATOR_ADDRESS)&&same(config.collection,pin.collection)&&same(config.pool,pin.pool)&&same(config.collectionCodeHash,pin.collectionCodeHash)&&same(config.poolCodeHash,pin.poolCodeHash)&&(config.assets?.length===1||config.usdcMint===true&&config.assets?.length===2&&same(config.assets[1].address,USDC_ASSET.address)&&same(config.assets[1].codeHash,USDC_ASSET.codeHash)&&config.assets[1].decimals===6&&same(config.mintAsset?.address,USDC_ASSET.address))&&same(config.assets[0].address,pin.asset.address)&&same(config.assets[0].codeHash,pin.asset.codeHash);
}
export function creatorMintPlan(config,account,editionId){
 if(!creatorMintAllowed(config,account))throw Error('Creator mint requires the collection owner wallet');
 if(typeof editionId!=='string'||!/^\d{6}-[NS]$/.test(editionId))throw Error('Choose an island and orientation first');
 const tokenId=BigInt(canonicalTokenId(editionId)),uri='https://islands-kappa.vercel.app/nft/'+editionId+'.json';
 return {to:pin.collection,account:CREATOR_ADDRESS,tokenId,editionId,uri,value:0n,data:encodeFunctionData({abi:creatorMintAbi,functionName:'issue',args:[CREATOR_ADDRESS,tokenId,uri]})};
}
export async function reviewCreatorMint(client,config,account,editionId){
 const p=creatorMintPlan(config,account,editionId),block=await client.getBlock({blockTag:'finalized'});
 const read=await assertRecoveryDeployment(client,config,block.number);
 const cr=(name,args=[])=>read(p.to,creatorMintAbi,name,args);
 const [owner,offer,edition,pending,reserved]=await Promise.all([cr('owner'),cr('mintOffers',[p.tokenId]),cr('editions',[p.tokenId]),cr('pendingDraws'),cr('reservedEdition',[p.tokenId])]);
 if(!same(owner,account)||!offer[0]||offer[1]!==p.uri||!same(edition[0],keccak256(stringToHex(p.uri)))||!hash(edition[1])||edition[1]===('0x'+'00'.repeat(32)))throw Error('Edition unavailable or metadata changed');
 if(pending!==0n||reserved!==false)throw Error('Wait for pending random requests to settle; creator issuance must not change their inventory');
 if(!same((await client.getBlock({blockNumber:block.number})).hash,block.hash))throw Error('Base snapshot changed');
 const tx={account:p.account,to:p.to,data:p.data,value:0n};
 await client.call(tx);
 const [gas,gasPrice,balance]=await Promise.all([client.estimateGas(tx),client.getGasPrice(),client.getBalance({address:p.account})]);
 if(balance<=gas*gasPrice)throw Error('Insufficient ETH for estimated execution gas');
 return {...p,estimatedGasCost:gas*gasPrice,reviewedAt:Date.now()};
}
export function verifyCreatorMintReceipt(receipt,p){
 if(receipt.status!=='success'||!same(receipt.from,p.account)||!same(receipt.to,p.to))throw Error('Creator mint receipt mismatch');
 const events=receipt.logs.filter(l=>same(l.address,p.to)).flatMap(l=>{try{return [decodeEventLog({abi:creatorMintAbi,data:l.data,topics:l.topics})];}catch{return [];}});
 if(!events.some(e=>e.eventName==='Transfer'&&same(e.args.from,zeroAddress)&&same(e.args.to,p.account)&&e.args.tokenId===p.tokenId)||events.some(e=>e.eventName==='PaidMint'))throw Error('Expected unpaid creator issuance not confirmed');
}
export async function executeCreatorMint({client,config,wallet,getWallet,reviewed,getEdition,storage,locks,onStatus=()=>{},onHash=()=>{}}){
 if(!creatorMintAllowed(config,wallet.address)||!locks?.request||!storage)throw Error('Creator mint or safe browser locking unavailable');
 const key=flexiblePendingKey(config.collection,wallet.address);
 const check=()=>{if(Date.now()-reviewed.reviewedAt>90000||getEdition()!==reviewed.editionId)throw Error('Selection or review expired');};
 return locks.request(key,{ifAvailable:true},async lock=>{
  if(!lock||storage.getItem(key))throw Error('Previous transaction unresolved. Check wallet and BaseScan.');
  onStatus('Step 1/4: checking connected Base wallet.');
  check();await assertFlexibleWallet(wallet,getWallet);
  onStatus('Step 2/4: rechecking finalized Base state and simulating issuance.');
  let p;try{p=await reviewCreatorMint(client,config,wallet.address,reviewed.editionId);}catch(e){throw Error('Preflight failed (no transaction requested): '+(e.shortMessage||e.message),{cause:e});}
  if(p.data!==reviewed.data||!same(p.to,reviewed.to))throw Error('Creator mint changed');
  onStatus('Gas estimate '+formatUnits(p.estimatedGasCost,18)+' ETH; L1 fees additional. Confirm in wallet. No KEY payment.');
  check();await assertFlexibleWallet(wallet,getWallet);check();
  const checkpoint=await client.getBlock({blockTag:'finalized'});
  const [finalNonce,latestNonce,pendingNonce]=await Promise.all([client.getTransactionCount({address:p.account,blockNumber:checkpoint.number}),client.getTransactionCount({address:p.account,blockTag:'latest'}),client.getTransactionCount({address:p.account,blockTag:'pending'})]);
  if(!Number.isSafeInteger(finalNonce)||finalNonce!==latestNonce||latestNonce!==pendingNonce||!hash(checkpoint.hash))throw Error('Wallet has unsettled activity. No transaction requested.');
  check();await assertFlexibleWallet(wallet,getWallet);check();
  storage.setItem(key,JSON.stringify({state:'unknown',to:p.to,dataHash:keccak256(p.data),value:'0',action:'creator-mint',editionId:p.editionId,checkpoint:{block:String(checkpoint.number),hash:checkpoint.hash,nonce:finalNonce},createdAt:Date.now()}));
  onStatus('Step 3/4: waiting for wallet confirmation.');
  let h;try{h=await wallet.provider.request({method:'eth_sendTransaction',params:[{chainId:'0x2105',from:p.account,to:p.to,data:p.data,value:'0x0'}]});}catch(e){if(Number(e?.code)===4001){storage.removeItem(key);throw Error('Wallet confirmation cancelled.');}throw Error('Wallet submission returned an error; submission status unknown ('+(e?.code??'no code')+'): '+(e.shortMessage||e.message),{cause:e});}
  if(!hash(h))throw Error('Unknown submission. Do not retry.');
  storage.setItem(key,JSON.stringify({state:'submitted',hash:h,to:p.to,dataHash:keccak256(p.data),value:'0',action:'creator-mint'}));onHash(h);
  onStatus('Step 4/4: transaction hash received; checking Base receipt.');
  let receipt,actual;try{receipt=await client.waitForTransactionReceipt({hash:h,confirmations:2,timeout:60000});actual=await client.getTransaction({hash:h});}catch(e){throw Error('Transaction submitted; receipt verification incomplete: '+(e.shortMessage||e.message),{cause:e});}
  if(!same(receipt.transactionHash,h)||!same(actual.hash,h)||!same(actual.from,p.account)||!same(actual.to,p.to)||actual.input!==p.data||actual.value!==0n)throw Error('Transaction identity mismatch');
  if(receipt.status==='reverted'){storage.removeItem(key);throw Error('Creator mint reverted');}
  verifyCreatorMintReceipt(receipt,p);
  const owner=await client.readContract({address:p.to,abi:creatorMintAbi,functionName:'ownerOf',args:[p.tokenId],blockNumber:receipt.blockNumber});
  if(!same(owner,p.account))throw Error('NFT ownership not confirmed');
  storage.removeItem(key);return {hash:h,tokenId:p.tokenId};
 });
}

// Recovery for the single legacy no-hash submission observed after the user's
// 000001-S attempt. Never clear a submitted/hash-bearing or unrelated record.
// Both independent RPCs confirmed this finalized checkpoint after the attempt.
// Require the exact same unconsumed owner nonce and unissued edition again.
const legacyCheckpoint=Object.freeze({block:66189300n,hash:'0x2d48834f0af3c66e578f340c1629b622125ee89c813c28f9bd2ae478aa35878e',nonce:18438,editionId:'000001-S'});
export function legacyCreatorRecoveryRecord(config,account,raw){
 if(!creatorMintAllowed(config,account)||!raw)return false;
 try{
  const r=JSON.parse(raw),p=creatorMintPlan(config,account,legacyCheckpoint.editionId);
  return r.state==='unknown'&&!r.hash&&r.action==='creator-mint'&&same(r.to,p.to)&&same(r.dataHash,keccak256(p.data))&&r.value==='0';
 }catch{return false;}
}
export async function recoverLegacyCreatorLock({clients,config,wallet,getWallet,storage,locks,acknowledged}){
 if(acknowledged!==true||!locks?.request||!storage||clients?.length!==2||clients[0]===clients[1])throw Error('Explicit recovery consent and two independent Base connections required');
 const key=flexiblePendingKey(config.collection,wallet.address);
 return locks.request(key,{ifAvailable:true},async lock=>{
  const raw=storage.getItem(key);
  if(!lock||!legacyCreatorRecoveryRecord(config,wallet.address,raw))throw Error('This is not the verified legacy creator attempt. Do not retry.');
  await assertFlexibleWallet(wallet,getWallet);
  const p=creatorMintPlan(config,wallet.address,legacyCheckpoint.editionId);
  const results=await Promise.all(clients.map(async client=>{
   const historical=await client.getBlock({blockNumber:legacyCheckpoint.block});
   if(!same(historical.hash,legacyCheckpoint.hash))throw Error('Prior finalized checkpoint not verified');
   const block=await client.getBlock({blockTag:'finalized'});
   if(block.number<legacyCheckpoint.block)throw Error('Base provider is behind');
   const read=await assertRecoveryDeployment(client,config,block.number);
   const [owner,offer,issued,finalNonce,latestNonce,pendingNonce]=await Promise.all([
    read(p.to,creatorMintAbi,'owner'),read(p.to,creatorMintAbi,'mintOffers',[p.tokenId]),
    read(p.to,parseAbi(['function issuedCount() view returns(uint256)']),'issuedCount'),
    client.getTransactionCount({address:p.account,blockNumber:block.number}),
    client.getTransactionCount({address:p.account,blockTag:'latest'}),
    client.getTransactionCount({address:p.account,blockTag:'pending'})
   ]);
   if(!same(owner,p.account)||offer[0]!==true||offer[1]!==p.uri||issued!==0n||
      [finalNonce,latestNonce,pendingNonce].some(n=>n!==legacyCheckpoint.nonce))throw Error('Wallet nonce or edition state changed. Keep lock; inspect transaction history.');
   if(!same((await client.getBlock({blockNumber:block.number})).hash,block.hash))throw Error('Base snapshot changed');
   return true;
  }));
  if(!results.every(Boolean))throw Error('Recovery proof unavailable');
  await assertFlexibleWallet(wallet,getWallet);
  if(storage.getItem(key)!==raw)throw Error('Pending record changed');
  storage.removeItem(key);
  return 'Verified old attempt did not mint an NFT and no newer nonce is visible. Local lock cleared. Review again before signing.';
 });
}

// Resolve only a creator issuance record using an exact finalized transaction.
// A missing hash alone is not evidence that an earlier submission failed.
export function isCreatorPendingRecord(config,account,raw){
 if(!creatorMintAllowed(config,account)||!raw)return false;
 try{const r=JSON.parse(raw);return ['unknown','submitted'].includes(r.state)&&r.action==='creator-mint'&&same(r.to,config.collection)&&hash(r.dataHash)&&r.value==='0'&&(r.state==='submitted'?hash(r.hash):!r.hash);}catch{return false;}
}
export function matchCreatorPendingTransaction(config,account,raw,transactionHash,tx){
 if(!isCreatorPendingRecord(config,account,raw)||!hash(transactionHash))throw Error('No matching creator mint record.');
 const r=JSON.parse(raw);
 if((r.hash&&!same(r.hash,transactionHash))||!same(tx.hash,transactionHash)||!same(tx.from,account)||!same(tx.to,r.to)||tx.value!==0n||!same(keccak256(tx.input),r.dataHash))throw Error('Transaction does not match the unresolved creator mint.');
 const decoded=decodeFunctionData({abi:creatorMintAbi,data:tx.input});
 if(decoded.functionName!=='issue'||!same(decoded.args[0],account))throw Error('Transaction is not owner issuance.');
 const uri=decoded.args[2],id=typeof uri==='string'?uri.match(/^https:\/\/islands-kappa\.vercel\.app\/nft\/(\d{6}-[NS])\.json$/)?.[1]:null;
 const p=creatorMintPlan(config,account,id);if(p.data!==tx.input||p.tokenId!==decoded.args[1])throw Error('Noncanonical creator transaction.');return p;
}
export async function recoverConfirmedCreatorLock({clients,config,wallet,getWallet,storage,locks,transactionHash}){
 if(!locks?.request||!storage||clients?.length!==2||clients[0]===clients[1]||!hash(transactionHash))throw Error('Enter the complete BaseScan transaction hash.');
 const key=flexiblePendingKey(config.collection,wallet.address);
 return locks.request(key,{ifAvailable:true},async lock=>{
  const raw=storage.getItem(key);if(!lock||!isCreatorPendingRecord(config,wallet.address,raw))throw Error('No matching unresolved creator mint.');
  await assertFlexibleWallet(wallet,getWallet);
  const results=await Promise.all(clients.map(async c=>{
   const [tx,receipt,finalized]=await Promise.all([c.getTransaction({hash:transactionHash}),c.getTransactionReceipt({hash:transactionHash}),c.getBlock({blockTag:'finalized'})]);
   const p=matchCreatorPendingTransaction(config,wallet.address,raw,transactionHash,tx);
   if(!same(receipt.transactionHash,transactionHash)||!same(receipt.from,p.account)||!same(receipt.to,p.to)||tx.blockNumber!==receipt.blockNumber||!same(tx.blockHash,receipt.blockHash)||receipt.blockNumber>finalized.number)throw Error('Transaction is not finalized or receipt identity differs.');
   const block=await c.getBlock({blockNumber:receipt.blockNumber});if(!same(block.hash,receipt.blockHash))throw Error('Receipt block mismatch.');
   await assertRecoveryDeployment(c,config,finalized.number);
   if(receipt.status==='success')verifyCreatorMintReceipt(receipt,p);else if(receipt.status!=='reverted')throw Error('Unknown receipt status.');
   return {status:receipt.status,blockHash:receipt.blockHash,tokenId:p.tokenId};
  }));
  if(results[0].status!==results[1].status||!same(results[0].blockHash,results[1].blockHash)||results[0].tokenId!==results[1].tokenId)throw Error('Base providers disagree. Keep the pending record.');
  await assertFlexibleWallet(wallet,getWallet);if(storage.getItem(key)!==raw)throw Error('Pending record changed.');storage.removeItem(key);
  return results[0].status==='success'?'Previous Creator Mint confirmed · NFT #'+results[0].tokenId+'. Local lock cleared.':'Previous Creator Mint reverted on Base. Local lock cleared. Review again before signing.';
 });
}

// Hashless recovery is restricted to the exact canonical owner issuance intent.
// A legacy record has no timestamp/nonce, so use the pinned historical checkpoint
// and require an explicit wallet-side check; no assumption that a missing hash alone proves failure.
export function identifyHashlessCreatorIntent(config,account,raw,editionIds){
 if(!isCreatorPendingRecord(config,account,raw))return null;
 const r=JSON.parse(raw);if(r.state!=='unknown'||r.hash||!Array.isArray(editionIds)||editionIds.length>20000)return null;
 const ids=r.editionId?[r.editionId]:editionIds;
 for(const id of ids){if(!editionIds.includes(id))continue;let p;try{p=creatorMintPlan(config,account,id);}catch{continue;}if(!same(keccak256(p.data),r.dataHash))continue;
  let checkpoint=legacyCheckpoint;
  if(r.checkpoint){const c=r.checkpoint;if(typeof c.block!=='string'||!/^\d{1,20}$/.test(c.block)||!hash(c.hash)||!Number.isSafeInteger(c.nonce)||c.nonce<0)return null;checkpoint={block:BigInt(c.block),hash:c.hash,nonce:c.nonce};}
  else if(r.editionId||r.createdAt)return null;
  return {plan:p,checkpoint};
 }
 return null;
}
export async function recoverHashlessCreatorLock({clients,config,wallet,getWallet,storage,locks,acknowledged,editionIds}){
 if(acknowledged!==true||!locks?.request||!storage||clients?.length!==2||clients[0]===clients[1])throw Error('Confirm no pending wallet request and use two independent Base connections.');
 const key=flexiblePendingKey(config.collection,wallet.address);
 return locks.request(key,{ifAvailable:true},async lock=>{
  const raw=storage.getItem(key),intent=identifyHashlessCreatorIntent(config,wallet.address,raw,editionIds);
  if(!lock||!intent)throw Error('Unrecognized pending record. No lock cleared.');
  const {plan:p,checkpoint}=intent;await assertFlexibleWallet(wallet,getWallet);
  const results=await Promise.all(clients.map(async client=>{
   const [prior,finalized,priorNonce,latestNonce,pendingNonce]=await Promise.all([client.getBlock({blockNumber:checkpoint.block}),client.getBlock({blockTag:'finalized'}),client.getTransactionCount({address:p.account,blockNumber:checkpoint.block}),client.getTransactionCount({address:p.account,blockTag:'latest'}),client.getTransactionCount({address:p.account,blockTag:'pending'})]);
   if(!same(prior.hash,checkpoint.hash)||finalized.number<checkpoint.block||[priorNonce,latestNonce,pendingNonce].some(n=>n!==checkpoint.nonce))throw Error('Wallet activity differs from checkpoint. No lock cleared.');
   const read=await assertRecoveryDeployment(client,config,finalized.number),cr=(name,args=[])=>read(p.to,creatorMintAbi,name,args);
   const [owner,offer,edition,finalNonce]=await Promise.all([cr('owner'),cr('mintOffers',[p.tokenId]),cr('editions',[p.tokenId]),client.getTransactionCount({address:p.account,blockNumber:finalized.number})]);
   if(!same(owner,p.account)||offer[0]!==true||offer[1]!==p.uri||!same(edition[0],keccak256(stringToHex(p.uri)))||finalNonce!==checkpoint.nonce)throw Error('Edition or wallet state changed. No lock cleared.');
   if(!same((await client.getBlock({blockNumber:finalized.number})).hash,finalized.hash))throw Error('Base snapshot changed. No lock cleared.');
   // Recheck the latest and pending nonce after the other reads.
   const nonces=await Promise.all(['latest','pending'].map(blockTag=>client.getTransactionCount({address:p.account,blockTag})));
   if(nonces.some(n=>n!==checkpoint.nonce))throw Error('New wallet activity detected. No lock cleared.');
   return true;
  }));
  if(!results.every(Boolean))throw Error('Recovery proof unavailable.');
  await assertFlexibleWallet(wallet,getWallet);if(storage.getItem(key)!==raw)throw Error('Pending record changed.');storage.removeItem(key);
  return 'Edition #'+p.editionId+' remains available; no nonce change or pending transaction visible on either Base RPC. Local lock cleared. Review again before signing.';
 });
}
