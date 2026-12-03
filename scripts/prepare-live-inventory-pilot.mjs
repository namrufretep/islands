// Read-only live preflight and unsigned exact call review. No wallet access or broadcast.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {parseAbi,encodeFunctionData,keccak256,stringToHex} from 'viem';
import {rewardClients} from '../server/reward-evidence.js';
const owner='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1';
const collection='0x2121444f90756f6de90098d361294083522435a9';
const pool='0x948eb460cd293ea453e945fcbb6239cea5020caf';
const zero='0x'+'0'.repeat(64),origin='https://islands-kappa.vercel.app';
const expectedMetadata=['52d7af0f6ada760787a2b1e24363251f9fc93046062bf7b2a7ea328ace8f949e','9d807effc18ed8cdb92182f8ef2d6260b8979481ed8a22121f3e6b1faca7be93'];
const expectedImages=['edb32f4e7d04d797a26864ee10c5a7715ac883d2a39d45ca5e2350fbe17b8869','ce09a0ca71534d5ebd1ee727bafce67770c543e99486c2dce269b5e22b667853'];
const assert=(x,msg)=>{if(!x)throw Error(msg);};
const sha=b=>createHash('sha256').update(b).digest('hex');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const norm=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():typeof v==='string'&&v.startsWith('0x')?v.toLowerCase():v);
const eq=(a,b)=>norm(a)===norm(b);
const abi=parseAbi(['function owner() view returns (address)','function rewardPool() view returns (address)','function keyMintEnabled() view returns (bool)','function randomMintEnabled() view returns (bool)','function issuedCount() view returns (uint256)','function pendingDraws() view returns (uint256)','function availableInPool(bytes32) view returns (uint256)','function editions(uint256) view returns (bytes32 metadataHash,bytes32 imageSha256)','function editionRegion(uint256) view returns (bytes32)','function randomEligible(uint256) view returns (bool)','function reservedEdition(uint256) view returns (bool)','function mintOffers(uint256) view returns (uint256 price,string metadataURI)','function registerEdition(uint256,bool,string,bytes32)','function setEditionRegion(uint256,bytes32)','function setRandomEligibility(uint256,bool)','function setMintOffer(uint256,string,uint256)']);
const raw=await readFile('/tmp/inventory/shared-inventory.json');
const plan=JSON.parse(raw),pilot=JSON.parse(await readFile('/tmp/inventory/pilot-review.json'));
const deployed=JSON.parse(await readFile('/tmp/deployment/verified-reward-deployment.json'));
const simulation=JSON.parse(await readFile('/tmp/sim/inventory-pilot-evidence.json'));
assert(sha(raw)===pilot.sharedInventorySha256&&plan.editions===1008&&plan.creator.toLowerCase()===owner&&!plan.publicMintApproved,'Wrong inventory');
assert(deployed.status==='closed_state_verified_not_release_approval'&&deployed.collection===collection&&deployed.pool===pool,'Wrong closed deployment');
assert(simulation.status==='local_fork_pilot_pass_not_mainnet_approval'&&simulation.collection===collection&&eq(simulation.tokens,[1,2])&&simulation.calls.length===8,'Missing local pilot evidence');
const region=keccak256(stringToHex('Subantarctic'));
const calls=[],assets=[];
async function get(url,max){
 assert(new URL(url).origin===origin,'Noncanonical asset URL');
 const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(30000)});
 assert(r.ok,'Asset HTTP '+r.status);const b=Buffer.from(await r.arrayBuffer());
 assert(b.length>0&&b.length<=max,'Invalid asset length');return b;
}
for(let i=0;i<2;i++){
 const e=plan.entries[i],id=i+1,uri=origin+'/nft/000001-'+(i?'S':'N')+'.json',image='0x'+expectedImages[i];
 assert(e.tokenId===id&&e.region===region&&e.regionLabel==='Subantarctic'&&eq(e.registration.args,[1,Boolean(i),uri,image]),'Wrong pilot edition');
 const m=await get(uri,1000000);assert(sha(m)===expectedMetadata[i],'Live metadata changed');
 const meta=JSON.parse(m),img=await get(meta.image,25000000);
 assert(sha(img)===expectedImages[i],'Live image changed');
 assets.push({id,uri,metadataSha256:sha(m),imageSha256:sha(img)});
 const operations=[['registerEdition',[1n,Boolean(i),uri,image]],['setEditionRegion',[BigInt(id),region]],['setRandomEligibility',[BigInt(id),true]],['setMintOffer',[BigInt(id),uri,750000n*10n**18n]]];
 for(const [functionName,args] of operations)calls.push({to:collection,value:'0x0',data:encodeFunctionData({abi,functionName,args})});
}
const clients=rewardClients(process.env.ISLANDS_BASE_RPC_A,process.env.ISLANDS_BASE_RPC_B);
const tips=await Promise.all(clients.map(async c=>{assert(await c.getChainId()===8453,'Wrong chain');return (await c.getBlock({blockTag:'finalized'})).number;}));
const blockNumber=tips.reduce((a,b)=>a<b?a:b);
assert(blockNumber>=BigInt(deployed.verifiedBlock),'Finality lag');
const evidence=await Promise.all(clients.map(async c=>{
 const block=await c.getBlock({blockNumber});
 assert(keccak256(await c.getBytecode({address:collection,blockNumber}))===deployed.collectionCodeHash,'Collection code mismatch');
 assert(keccak256(await c.getBytecode({address:pool,blockNumber}))===deployed.poolCodeHash,'Pool code mismatch');
 const read=async(functionName,args=[])=>{await wait(850);return c.readContract({address:collection,abi,functionName,args,blockNumber});};
 const check=async(name,args,expected)=>assert(eq(await read(name,args),expected),'Unexpected state: '+name+' '+args);
 for(const [name,args,expected] of [['owner',[],owner],['rewardPool',[],pool],['keyMintEnabled',[],false],['randomMintEnabled',[],false],['issuedCount',[],0n],['pendingDraws',[],0n],['availableInPool',[zero],0n],['availableInPool',[region],0n]])await check(name,args,expected);
 for(const id of [1n,2n])for(const [name,expected] of [['editions',[zero,zero]],['editionRegion',zero],['randomEligible',false],['reservedEdition',false],['mintOffers',[0n,'']]])await check(name,[id],expected);
 const latest=await c.getBlock({blockTag:'latest'});
 const nonce=await c.getTransactionCount({address:owner,blockTag:'latest'}),pending=await c.getTransactionCount({address:owner,blockTag:'pending'});
 assert(nonce===pending,'Pending creator transaction; reconcile first');
 return {blockHash:block.hash,nonce,latestBlock:latest.number.toString(),balance:(await c.getBalance({address:owner})).toString(),gasPrice:(await c.getGasPrice()).toString()};
}));
assert(evidence[0].blockHash===evidence[1].blockHash&&evidence[0].nonce===evidence[1].nonce,'Independent RPC disagreement');
const result={status:'unsigned_review_only_not_authorized',chainId:8453,owner,collection,pool,atomicRequired:true,calls,assets,region,verifiedBlock:blockNumber.toString(),verifiedBlockHash:evidence[0].blockHash,observedNonce:evidence[0].nonce,providerObservations:evidence,simulationSequentialGas:simulation.sumGasUsed,callDigestSha256:sha(Buffer.from(JSON.stringify(calls))),limitations:['No actual atomic wallet gas estimate or transaction.','Finalized state only; fresh preflight required before wallet request.','External review and separate owner pilot approval outstanding.','Mint flags must remain off.']};
await writeFile('/tmp/live-pilot-review.json',JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({...result,calls:result.calls.map(x=>({...x,data:x.data.slice(0,10)}))},null,2));
