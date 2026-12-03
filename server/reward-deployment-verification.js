// Read-only verification after an explicitly approved closed creation transaction.
// No signing, wallet access, transaction generation or broadcasting.
import {createHash} from 'node:crypto';
import {keccak256,encodeAbiParameters,parseAbi,zeroAddress} from 'viem';
import {CREATOR_ADDRESS,KEY_ADDRESS,ROYALTY_RECIPIENT,MODE_KEY_PRICES} from '../src/launch-config.js';
const addr=x=>{if(typeof x!=='string'||!/^0x[0-9a-f]{40}$/i.test(x))throw Error('Invalid address');return x.toLowerCase();};
const hex=x=>{if(typeof x!=='string'||!/^0x(?:[0-9a-f]{2})+$/i.test(x))throw Error('Invalid bytecode');return x.toLowerCase();};
const sha=x=>createHash('sha256').update(Buffer.from(hex(x).slice(2),'hex')).digest('hex');
const hash=x=>{if(typeof x!=='string'||!/^0x[0-9a-f]{64}$/i.test(x))throw Error('Invalid hash');return x.toLowerCase();};
const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const clean=x=>JSON.parse(JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v));
const collectionAbi=parseAbi(['function owner() view returns (address)','function CREATOR() view returns (address)','function KEY() view returns (address)','function MINT_PROCEEDS_RECIPIENT() view returns (address)','function ROYALTY_RECIPIENT() view returns (address)','function rewardPool() view returns (address)','function keyMintEnabled() view returns (bool)','function randomMintEnabled() view returns (bool)','function discountVerifier() view returns (address)','function entropy() view returns (address)','function entropyProvider() view returns (address)','function issuedCount() view returns (uint256)','function drawCount() view returns (uint256)','function pendingDraws() view returns (uint256)','function escrowedKey() view returns (uint256)','function availableInPool(bytes32) view returns (uint256)','function DIRECT_PRICE() view returns (uint256)','function BLIND_PRICE() view returns (uint256)','function REGIONAL_PRICE() view returns (uint256)','function royaltyInfo(uint256,uint256) view returns (address,uint256)']);
const poolAbi=parseAbi(['function collection() view returns (address)','function key() view returns (address)','function creator() view returns (address)','function rankingVerifier() view returns (address)','function ROUND_SIZE() view returns (uint256)','function FINALITY_DELAY() view returns (uint256)','function contribution(uint256) pure returns (uint256)','function paidPurchases() view returns (uint256)','function liabilities() view returns (uint256)','function openRound() view returns (uint256)','function rounds(uint256) view returns (uint256,uint256,bool,bytes32)']);
const keyAbi=parseAbi(['function balanceOf(address) view returns (uint256)','function decimals() view returns (uint8)']);
const ZERO_HASH='0x'+'0'.repeat(64);
// Retry only explicit rate-limit responses; semantic failures remain fatal.
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function rateLimited(error){
 for(let e=error,i=0;e&&i<12;e=e.cause,i++)if(e.status===429||e.statusCode===429)return true;
 return false;
}
async function pacedRead(operation,delay){
 if(delay)await sleep(delay);
 for(let attempt=0;;attempt++){
  try{return await operation();}
  catch(e){if(!rateLimited(e)||attempt>=4)throw e;await sleep(1000*2**attempt);}
 }
}
export function verifyRuntimeTemplate(actual,artifact){
 const template=Buffer.from(hex(artifact.runtimeTemplate).slice(2),'hex'),runtime=Buffer.from(hex(actual).slice(2),'hex');
 assert(sha(artifact.runtimeTemplate)===artifact.runtimeTemplateSha256,'Runtime template hash mismatch');
 assert(template.length===runtime.length&&runtime.length===artifact.runtimeBytes&&runtime.length<=24576,'Runtime size mismatch');
 const seen=new Set();
 for(const group of Object.values(artifact.immutableReferences??{})){
  assert(Array.isArray(group)&&group.length>0,'Invalid immutable references');
  let value;
  for(const {start,length} of group){
   assert(Number.isSafeInteger(start)&&Number.isSafeInteger(length)&&start>=0&&length===32&&start+length<=runtime.length,'Invalid immutable range');
   for(let i=start;i<start+length;i++){assert(!seen.has(i)&&template[i]===0,'Overlapping or nonzero immutable template');seen.add(i);}
   const next=runtime.subarray(start,start+length).toString('hex');
   assert(value===undefined||value===next,'Inconsistent immutable values');value=next;
   runtime.fill(0,start,start+length);
  }
 }
 assert(template.equals(runtime),'Runtime differs from reviewed template outside immutables');
 return keccak256(hex(actual));
}
export async function verifyClosedRewardDeployment({clients,manifest,manifestSha256,manifestBytes,txHash,verifier,readDelayMs=0}){
 assert(Buffer.isBuffer(manifestBytes)&&/^[0-9a-f]{64}$/.test(manifestSha256)&&createHash('sha256').update(manifestBytes).digest('hex')===manifestSha256,'Reviewed manifest digest mismatch');
 assert(same(JSON.parse(manifestBytes.toString()),manifest),'Manifest content mismatch');
 assert(manifest.status==='review_only_not_deployed'&&manifest.chainId===8453&&manifest.compiler==='0.8.24'&&manifest.optimizerRuns===1&&manifest.viaIR===true,'Wrong review manifest');
 assert(Array.isArray(clients)&&clients.length===2&&clients[0]!==clients[1],'Two RPC clients required');
 verifier=addr(verifier);txHash=hash(txHash);
 assert(verifier===addr(CREATOR_ADDRESS),'Creator approval wallet required');
 const creator=addr(CREATOR_ADDRESS),key=addr(KEY_ADDRESS),royalty=addr(ROYALTY_RECIPIENT);
 const creation=hex(manifest.collection.creationTemplate);
 assert(sha(creation)===manifest.collection.creationTemplateSha256&&manifest.collection.constructorArgumentBytes===32,'Creation template mismatch');
 const expectedInput=creation+encodeAbiParameters([{type:'address'}],[verifier]).slice(2);
 assert((expectedInput.length-2)/2<=49152,'Creation size exceeds limit');
 const tips=await Promise.all(clients.map(async c=>{assert(await c.getChainId()===8453,'Wrong chain');const b=await c.getBlock({blockTag:'finalized'});assert(typeof b.number==='bigint','Finality unavailable');return b.number;}));
 const blockNumber=tips[0]<tips[1]?tips[0]:tips[1];
 const results=await Promise.all(clients.map(async c=>{
  const [tx,receipt,block]=await Promise.all([c.getTransaction({hash:txHash}),c.getTransactionReceipt({hash:txHash}),c.getBlock({blockNumber})]);
  assert(tx.to===null,'Creation transaction has a recipient');
  assert(addr(tx.from)===creator,'Creation sender mismatch');
  assert(tx.value===0n,'Creation value is nonzero');
  assert(hex(tx.input)===expectedInput,'Creation input mismatch');
  assert(receipt.status==='success','Creation receipt failed');
  assert(receipt.to===null,'Creation receipt has a recipient');
  assert(addr(receipt.from)===creator,'Receipt sender mismatch');
  assert(hash(receipt.transactionHash)===txHash,'Receipt hash mismatch');
  assert(receipt.blockNumber<=blockNumber,'Finalized head lag: receipt '+receipt.blockNumber+' exceeds common finalized block '+blockNumber);
  const deploymentBlock=await c.getBlock({blockNumber:receipt.blockNumber});
  assert(hash(deploymentBlock.hash)===hash(receipt.blockHash),'Creation receipt is not canonical');
  const collection=addr(receipt.contractAddress);
  const read=(address,abi,functionName,args=[])=>pacedRead(()=>c.readContract({address,abi,functionName,args,blockNumber}),readDelayMs);
  const nr=(name,args=[])=>read(collection,collectionAbi,name,args);
  const pool=addr(await nr('rewardPool'));
  assert(![zeroAddress,collection,creator,verifier].includes(pool)&&collection!==verifier,'Invalid pool linkage');
  const [collectionCode,poolCode,prior]=await Promise.all([c.getBytecode({address:collection,blockNumber}),c.getBytecode({address:pool,blockNumber}),c.getBytecode({address:collection,blockNumber:receipt.blockNumber-1n})]);
  assert(!prior||prior==='0x','Collection existed before creation');
  const collectionCodeHash=verifyRuntimeTemplate(collectionCode,manifest.collection),poolCodeHash=verifyRuntimeTemplate(poolCode,manifest.pool);
  const pr=(name,args=[])=>read(pool,poolAbi,name,args);
  const checks=[
   [()=>nr('owner'),creator],[()=>nr('CREATOR'),creator],[()=>nr('KEY'),key],[()=>nr('MINT_PROCEEDS_RECIPIENT'),creator],[()=>nr('ROYALTY_RECIPIENT'),royalty],
   [()=>nr('keyMintEnabled'),false],[()=>nr('randomMintEnabled'),false],[()=>nr('discountVerifier'),zeroAddress],[()=>nr('entropy'),zeroAddress],[()=>nr('entropyProvider'),zeroAddress],
   [()=>nr('issuedCount'),0n],[()=>nr('drawCount'),0n],[()=>nr('pendingDraws'),0n],[()=>nr('escrowedKey'),0n],[()=>nr('availableInPool',[ZERO_HASH]),0n],
   [()=>nr('DIRECT_PRICE'),MODE_KEY_PRICES.direct],[()=>nr('BLIND_PRICE'),MODE_KEY_PRICES.blind],[()=>nr('REGIONAL_PRICE'),MODE_KEY_PRICES.regional],
   [()=>pr('collection'),collection],[()=>pr('key'),key],[()=>pr('creator'),creator],[()=>pr('rankingVerifier'),verifier],[()=>pr('ROUND_SIZE'),100n],[()=>pr('FINALITY_DELAY'),256n],[()=>pr('contribution',[100n]),15n],[()=>pr('paidPurchases'),0n],[()=>pr('liabilities'),0n],[()=>pr('openRound'),1n],[()=>pr('rounds',[1n]),[0n,0n,false,ZERO_HASH]],
   [()=>nr('royaltyInfo',[1n,10000n]),[royalty,1000n]],[()=>read(key,keyAbi,'decimals'),18],[()=>read(key,keyAbi,'balanceOf',[pool]),0n],[()=>read(key,keyAbi,'balanceOf',[collection]),0n]
  ];
  for(const [i,[operation,expected]] of checks.entries()){
   const actual=await operation();
   const normalize=v=>typeof v==='string'?v.toLowerCase():Array.isArray(v)?v.map(normalize):v;
   assert(same(clean(normalize(actual)),clean(normalize(expected))),'Closed-state check failed at index '+i);
  }
  assert(hash((await c.getBlock({blockNumber})).hash)===hash(block.hash),'Snapshot changed');
  return {chainId:8453,txHash,collection,pool,verifier,collectionCodeHash,poolCodeHash,deploymentBlock:receipt.blockNumber.toString(),verifiedBlock:blockNumber.toString(),verifiedBlockHash:hash(block.hash),creationDataSha256:sha(expectedInput),manifestSha256,status:'closed_state_verified_not_release_approval'};
 }));
 assert(same(results[0],results[1]),'Independent RPC disagreement');
 return results[0];
}
