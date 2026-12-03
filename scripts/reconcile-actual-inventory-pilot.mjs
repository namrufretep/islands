// Read-only reconciliation. Locate the creator's actual nonce-18393 transaction, never resend.
import {rewardClients} from '../server/reward-evidence.js';
import {parseAbi,decodeEventLog,keccak256,stringToHex} from 'viem';
import {writeFile} from 'node:fs/promises';
const owner='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1',collection='0x2121444f90756f6de90098d361294083522435a9',pool='0x948eb460cd293ea453e945fcbb6239cea5020caf';
const region=keccak256(stringToHex('Subantarctic')),zero='0x'+'0'.repeat(64),price=750000n*10n**18n;
const images=['0xedb32f4e7d04d797a26864ee10c5a7715ac883d2a39d45ca5e2350fbe17b8869','0xce09a0ca71534d5ebd1ee727bafce67770c543e99486c2dce269b5e22b667853'];
const uris=['https://islands-kappa.vercel.app/nft/000001-N.json','https://islands-kappa.vercel.app/nft/000001-S.json'];
const abi=parseAbi(['event EditionRegistered(uint256 indexed tokenId,uint256 indexed islandId,bool southUp,string metadataURI,bytes32 imageSha256)','event EditionRegionSet(uint256 indexed tokenId,bytes32 indexed region)','event RandomEligibilitySet(uint256 indexed tokenId,bool eligible)','event MintOfferUpdated(uint256 indexed tokenId,uint256 price,bytes32 metadataHash)','function owner() view returns (address)','function rewardPool() view returns (address)','function keyMintEnabled() view returns (bool)','function randomMintEnabled() view returns (bool)','function issuedCount() view returns (uint256)','function pendingDraws() view returns (uint256)','function availableInPool(bytes32) view returns (uint256)','function poolTokenAt(bytes32,uint256) view returns (uint256)','function editions(uint256) view returns (bytes32 metadataHash,bytes32 imageSha256)','function editionRegion(uint256) view returns (bytes32)','function randomEligible(uint256) view returns (bool)','function reservedEdition(uint256) view returns (bool)','function mintOffers(uint256) view returns (uint256 price,string metadataURI)']);
const norm=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():typeof v==='string'&&v.startsWith('0x')?v.toLowerCase():v);
const assert=(x,m)=>{if(!x)throw Error(m);};
const eq=(a,b,m)=>assert(norm(a)===norm(b),m);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const clients=rewardClients(process.env.ISLANDS_BASE_RPC_A,process.env.ISLANDS_BASE_RPC_B);
const codeHashes=['0x2a168d1bef46e4e87ef18402802d722e2b83d6e336829e3f0432d39e40b1a5a9','0xb7f98f94d0771543e5024a95d5a30f86a7301c387e7cc051ef8f22b31c0d0df4'];
const target=18393;
async function locate(c){
 eq(await c.getChainId(),8453,'Wrong chain');
 let lo=65490451n,hi=(await c.getBlock({blockTag:'latest'})).number;
 let b,tx;
 if(providedHash){
  tx=await c.getTransaction({hash:providedHash});
  assert(tx.from.toLowerCase()===owner&&tx.nonce===target&&tx.blockNumber!==null,'Provided hash is not the expected creator transaction');
  hi=tx.blockNumber;b=await c.getBlock({blockNumber:hi});
  eq(tx.blockHash,b.hash,'Provided hash is not canonical');
 }else{
 const n=async b=>{await sleep(250);return c.getTransactionCount({address:owner,blockNumber:b});};
 assert(await n(lo)===target&&await n(hi)>target,'Nonce 18393 not yet observed');
 while(hi-lo>1n){const mid=(hi+lo)/2n;if(await n(mid)>target)hi=mid;else lo=mid;}
 b=await c.getBlock({blockNumber:hi,includeTransactions:true});
 tx=b.transactions.find(t=>t.from.toLowerCase()===owner&&t.nonce===target);
 assert(tx,'Nonce change not explained by direct outgoing transaction');
 }
 const r=await c.getTransactionReceipt({hash:tx.hash});
 eq(r.status,'success','Receipt failed');eq(r.blockHash,b.hash,'Receipt block mismatch');
 eq(tx.value,0n,'Nonzero ETH transfer');eq(r.from,owner,'Receipt sender mismatch');
 const logs=r.logs.filter(l=>l.address.toLowerCase()===collection);
 eq(logs.length,8,'Unexpected number of collection events');
 for(let i=0;i<2;i++){
  const id=BigInt(i+1),expected=[
   ['EditionRegistered',{tokenId:id,islandId:1n,southUp:Boolean(i),metadataURI:uris[i],imageSha256:images[i]}],
   ['EditionRegionSet',{tokenId:id,region}],
   ['RandomEligibilitySet',{tokenId:id,eligible:true}],
   ['MintOfferUpdated',{tokenId:id,price,metadataHash:keccak256(stringToHex(uris[i]))}]];
  for(let j=0;j<4;j++){const decoded=decodeEventLog({abi,data:logs[i*4+j].data,topics:logs[i*4+j].topics,strict:true});eq(decoded.eventName,expected[j][0],'Event order mismatch');for(const [k,v] of Object.entries(expected[j][1]))eq(decoded.args[k],v,'Event argument '+k);}
 }
 // Any unexpected external logs are recorded for inspection, not silently discarded.
 const extraLogs=r.logs.filter(l=>l.address.toLowerCase()!==collection).map(l=>({address:l.address.toLowerCase(),topics:l.topics,data:l.data}));
 return {txHash:tx.hash,blockNumber:hi.toString(),blockHash:b.hash,from:tx.from.toLowerCase(),to:tx.to?.toLowerCase()??null,nonce:tx.nonce,value:tx.value.toString(),gasUsed:r.gasUsed.toString(),effectiveGasPrice:r.effectiveGasPrice.toString(),l1Fee:r.l1Fee?.toString()??null,transactionType:tx.type,authorizationList:tx.authorizationList??[],events:8,extraLogs};
}
const providedHash=process.env.ISLANDS_PILOT_TX_HASH;
if(providedHash&&!/^0x[0-9a-f]{64}$/i.test(providedHash))throw Error('Invalid supplied transaction hash');
const results=await Promise.all(clients.map(locate));
eq(results[0],results[1],'Independent receipt disagreement');const mined=results[0];
console.log(norm({status:'mined_exact_eight_events',...mined}));
async function stateAt(c,blockNumber){
 const b=await c.getBlock({blockNumber});
 for(const [i,address] of [collection,pool].entries()){await sleep(750);eq(keccak256(await c.getBytecode({address,blockNumber})),codeHashes[i],'Runtime mismatch');}
 const read=async(name,args=[])=>{await sleep(750);return c.readContract({address:collection,abi,functionName:name,args,blockNumber});};
 for(const [name,args,expected] of [['owner',[],owner],['rewardPool',[],pool],['keyMintEnabled',[],false],['randomMintEnabled',[],false],['issuedCount',[],0n],['pendingDraws',[],0n],['availableInPool',[zero],2n],['availableInPool',[region],2n]])eq(await read(name,args),expected,'Unexpected '+name);
 for(let i=0;i<2;i++){
  const id=BigInt(i+1);
  for(const [name,expected] of [['editions',[keccak256(stringToHex(uris[i])),images[i]]],['editionRegion',region],['randomEligible',true],['reservedEdition',false],['mintOffers',[price,uris[i]]]])eq(await read(name,[id]),expected,'Unexpected '+name+' '+id);
 }
 for(const p of [zero,region]){const ids=[await read('poolTokenAt',[p,0n]),await read('poolTokenAt',[p,1n])];eq(ids.map(String).sort(),['1','2'],'Incorrect pool membership');}
 eq((await c.getBlock({blockNumber})).hash,b.hash,'Snapshot changed');
 return {verifiedBlock:blockNumber.toString(),verifiedBlockHash:b.hash};
}
const minedState=await Promise.all(clients.map(c=>stateAt(c,BigInt(mined.blockNumber))));
eq(minedState[0],minedState[1],'Mined state disagreement');
console.log(norm({status:'mined_state_verified_not_finalized',...minedState[0],tokens:[1,2],mintFlags:false}));
if(process.env.ISLANDS_MINED_ONLY==='1'){
 const evidence={status:'closed_pilot_mined_verified_not_finalized',...mined,...minedState[0],collection,pool,tokens:[1,2],mintFlags:false};
 await writeFile('/tmp/mined-inventory-pilot.json',norm(evidence)+'\n',{flag:'wx'});
 console.log(norm(evidence));
 process.exit(0);
}
const deadline=Date.now()+30*60*1000;
let finalBlock;
while(true){
 const heads=await Promise.all(clients.map(c=>c.getBlock({blockTag:'finalized'})));
 finalBlock=heads.map(b=>b.number).reduce((a,b)=>a<b?a:b);
 console.log(norm({finalizedHeads:heads.map(b=>b.number),target:mined.blockNumber}));
 if(finalBlock>=BigInt(mined.blockNumber))break;
 assert(Date.now()<deadline,'Finality timeout');await sleep(30000);
}
const finalState=await Promise.all(clients.map(async c=>{eq((await c.getBlock({blockNumber:BigInt(mined.blockNumber)})).hash,mined.blockHash,'Creation block reorg');return stateAt(c,finalBlock);}));
eq(finalState[0],finalState[1],'Finalized state disagreement');
const evidence={status:'closed_pilot_finalized_verified_not_public_mint_approval',...mined,...finalState[0],collection,pool,tokens:[1,2],mintFlags:false};
await writeFile('/tmp/verified-inventory-pilot.json',norm(evidence)+'\n',{flag:'wx'});
console.log(norm(evidence));
