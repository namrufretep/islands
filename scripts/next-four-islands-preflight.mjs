// Read-only live review of the next four islands, using the original pinned asset plan.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {parseAbi,keccak256,stringToHex,encodeFunctionData} from 'viem';
import {rewardClients} from '../server/reward-evidence.js';
const owner='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1',collection='0x2121444f90756f6de90098d361294083522435a9',pool='0x948eb460cd293ea453e945fcbb6239cea5020caf',zero='0x'+'0'.repeat(64),origin='https://islands-kappa.vercel.app',price=750000n*10n**18n;
const assert=(x,m)=>{if(!x)throw Error(m);};
const norm=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():typeof v==='string'&&v.startsWith('0x')?v.toLowerCase():v);
const eq=(a,b,m)=>assert(norm(a)===norm(b),m);
const sha=b=>createHash('sha256').update(b).digest('hex');
const plan=JSON.parse(await readFile('/tmp/batches/remaining-inventory-batches.json'));
const pilot=JSON.parse(await readFile('/tmp/mined/mined-inventory-pilot.json'));
const raw=await readFile('original/public/launch/release-plan.json');
const release=JSON.parse(raw);
assert(sha(raw)===plan.releasePlanSha256&&plan.collection===collection&&plan.owner===owner&&plan.publicMintApproved===false,'Pinned release mismatch');
assert(pilot.status==='closed_pilot_mined_verified_not_finalized'&&pilot.collection===collection&&pilot.events===8&&pilot.extraLogs.length===0&&pilot.txHash==='0x3d93b382e504ef0219eedb43bd93ab35d28c1da8f00dce2f908d4dd0d1ec4943','Pilot evidence mismatch');
const group=plan.groups[0];
assert(group.sequence===1&&group.islands===4&&group.calls.length===32&&group.callDigestSha256==='56288560148215629f314fa0765b6a82b19038b2f7a385ea17367d5f8b4a9148'&&sha(JSON.stringify(group.calls))===group.callDigestSha256,'Next group mismatch');
const abi=parseAbi(['function owner() view returns (address)','function rewardPool() view returns (address)','function keyMintEnabled() view returns (bool)','function randomMintEnabled() view returns (bool)','function issuedCount() view returns (uint256)','function pendingDraws() view returns (uint256)','function availableInPool(bytes32) view returns (uint256)','function poolTokenAt(bytes32,uint256) view returns (uint256)','function editions(uint256) view returns (bytes32 metadataHash,bytes32 imageSha256)','function editionRegion(uint256) view returns (bytes32)','function randomEligible(uint256) view returns (bool)','function reservedEdition(uint256) view returns (bool)','function mintOffers(uint256) view returns (uint256 price,string metadataURI)','function registerEdition(uint256,bool,string,bytes32)','function setEditionRegion(uint256,bytes32)','function setRandomEligibility(uint256,bool)','function setMintOffer(uint256,string,uint256)']);
const assets=[],calls=[];
async function get(url,max){assert(new URL(url).origin===origin,'Noncanonical asset');const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(30000)});assert(r.ok,'Asset HTTP '+r.status);const b=Buffer.from(await r.arrayBuffer());assert(b.length>0&&b.length<=max,'Invalid asset length');return b;}
for(const e of group.entries){
 const expected=release.editions.find(x=>x.token_id===e.tokenId);
 const [island,south,uri,image]=e.registration.args;
 assert(expected&&expected.metadata_uri===uri&&'0x'+expected.image_sha256===image&&expected.region===e.regionLabel&&e.region===keccak256(stringToHex(e.regionLabel)),'Pinned edition mismatch');
 const m=await get(uri,1000000);assert(sha(m)===expected.metadata_sha256,'Live metadata mismatch '+uri);
 const meta=JSON.parse(m),img=await get(meta.image,25000000);
 assert(sha(img)===expected.image_sha256,'Live image mismatch '+uri);
 assets.push({id:e.tokenId,artworkId:e.artworkId,name:meta.name,uri,region:e.regionLabel,metadataSha256:sha(m),imageSha256:sha(img)});
 const operations=[['registerEdition',[BigInt(island),south,uri,image]],['setEditionRegion',[BigInt(e.tokenId),e.region]],['setRandomEligibility',[BigInt(e.tokenId),true]],['setMintOffer',[BigInt(e.tokenId),uri,price]]];
 for(const [functionName,args] of operations)calls.push({to:collection,value:'0x0',data:encodeFunctionData({abi,functionName,args})});
}
eq(calls,group.calls,'Re-encoded calls mismatch');
const clients=rewardClients(process.env.ISLANDS_BASE_RPC_A,process.env.ISLANDS_BASE_RPC_B);
const heads=await Promise.all(clients.map(c=>c.getBlockNumber()));const blockNumber=heads.reduce((a,b)=>a<b?a:b);
assert(blockNumber>=BigInt(pilot.blockNumber),'Stale chain head');
const checks=[['owner',[],owner],['rewardPool',[],pool],['keyMintEnabled',[],false],['randomMintEnabled',[],false],['issuedCount',[],0n],['pendingDraws',[],0n],['availableInPool',[zero],2n],['availableInPool',[keccak256(stringToHex('Subantarctic'))],2n],['poolTokenAt',[zero,0n],1n],['poolTokenAt',[zero,1n],2n]];
for(const id of [1n,2n]){const e=release.editions.find(x=>BigInt(x.token_id)===id);checks.push(['editions',[id],[keccak256(stringToHex(e.metadata_uri)),'0x'+e.image_sha256]],['editionRegion',[id],keccak256(stringToHex('Subantarctic'))],['randomEligible',[id],true],['reservedEdition',[id],false],['mintOffers',[id],[price,e.metadata_uri]]);}
for(const e of group.entries){const id=BigInt(e.tokenId);for(const [name,expected] of [['editions',[zero,zero]],['editionRegion',zero],['randomEligible',false],['reservedEdition',false],['mintOffers',[0n,'']]])checks.push([name,[id],expected]);}
const observations=await Promise.all(clients.map(async c=>{
 eq(await c.getChainId(),8453,'Wrong chain');
 const b=await c.getBlock({blockNumber}),prior=await c.getBlock({blockNumber:BigInt(pilot.blockNumber)});
 eq(prior.hash,pilot.blockHash,'Pilot block reorg');
 eq(keccak256(await c.getBytecode({address:collection,blockNumber})),'0x2a168d1bef46e4e87ef18402802d722e2b83d6e336829e3f0432d39e40b1a5a9','Collection code mismatch');
 eq(keccak256(await c.getBytecode({address:pool,blockNumber})),'0xb7f98f94d0771543e5024a95d5a30f86a7301c387e7cc051ef8f22b31c0d0df4','Pool code mismatch');
 for(let i=0;i<checks.length;i+=12){
 const page=checks.slice(i,i+12);
 const results=await c.multicall({contracts:page.map(([functionName,args])=>({address:collection,abi,functionName,args})),blockNumber,allowFailure:false});
 page.forEach(([name,args,expected],j)=>eq(results[j],expected,'Unexpected '+name+' '+args));}
 eq((await c.getBlock({blockNumber})).hash,b.hash,'Snapshot changed');
 const nonce=await c.getTransactionCount({address:owner,blockTag:'latest'}),pending=await c.getTransactionCount({address:owner,blockTag:'pending'});
 assert(nonce===pending,'Pending creator tx');
 return {blockHash:b.hash,nonce,balance:(await c.getBalance({address:owner})).toString(),gasPrice:(await c.getGasPrice()).toString()};
}));
eq(observations[0].blockHash,observations[1].blockHash,'RPC disagreement');
eq(observations[0].nonce,observations[1].nonce,'Nonce disagreement');
const evidence={status:'unsigned_next_group_review_not_authorized',chainId:8453,owner,collection,pool,atomicRequired:true,blockNumber:blockNumber.toString(),blockHash:observations[0].blockHash,observedNonce:observations[0].nonce,observations,assets,callDigestSha256:group.callDigestSha256,calls,gasReferencePilot:pilot.gasUsed,limitations:['Actual group gas not measured; no wallet submission.','Fresh preflight and exact wallet preview required.','All mints remain disabled.']};
await writeFile('/tmp/next-island-group-review.json',JSON.stringify(evidence,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({...evidence,calls:evidence.calls.map(x=>({...x,data:x.data.slice(0,10)}))}));
