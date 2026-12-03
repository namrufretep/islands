// Offline planning only. No wallet access, RPC, payment or submission.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {parseAbi,encodeFunctionData,keccak256,stringToHex} from 'viem';
const collection='0x2121444f90756f6de90098d361294083522435a9',owner='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1';
const abi=parseAbi(['function registerEdition(uint256,bool,string,bytes32)','function setEditionRegion(uint256,bytes32)','function setRandomEligibility(uint256,bool)','function setMintOffer(uint256,string,uint256)']);
const sha=x=>createHash('sha256').update(x).digest('hex');
const assert=(x,m)=>{if(!x)throw Error(m);};
const raw=await readFile('/tmp/inventory/shared-inventory.json');
const p=JSON.parse(raw),pilot=JSON.parse(await readFile('/tmp/inventory/pilot-review.json'));
assert(sha(raw)===pilot.sharedInventorySha256&&p.creator.toLowerCase()===owner&&p.editions===1008&&p.publicMintApproved===false,'Wrong inventory');
const pairs=[];
for(let i=0;i<p.entries.length;i+=2){
 const a=p.entries[i],b=p.entries[i+1];
 assert(a.tokenId+1===b.tokenId&&a.registration.args[0]===b.registration.args[0]&&a.registration.args[1]===false&&b.registration.args[1]===true&&a.region===b.region,'Invalid island pair');
 pairs.push([a,b]);
}
assert(pairs.length===504&&pairs[0][0].tokenId===1&&pairs[0][1].tokenId===2,'Pilot mismatch');
const groups=[];let cursor=1;
while(cursor<pairs.length){
 const size=groups.length===0?4:12;
 const entries=pairs.slice(cursor,cursor+size).flat();cursor+=entries.length/2;
 const calls=entries.flatMap(e=>{
  const [island,south,uri,image]=e.registration.args,id=BigInt(e.tokenId);
  assert(e.region===keccak256(stringToHex(e.regionLabel))&&/^0x[0-9a-f]{64}$/.test(image)&&e.randomEligible===true,'Wrong edition');
  const ops=[['registerEdition',[BigInt(island),south,uri,image]],['setEditionRegion',[id,e.region]],['setRandomEligibility',[id,true]],['setMintOffer',[id,uri,750000n*10n**18n]]];
  return ops.map(([functionName,args])=>({to:collection,value:'0x0',data:encodeFunctionData({abi,functionName,args})}));
 });
 const digest=sha(JSON.stringify(calls));
 groups.push({sequence:groups.length+1,tokenIds:entries.map(e=>e.tokenId),islands:entries.length/2,callCount:calls.length,callDigestSha256:digest,calldataBytes:calls.reduce((n,c)=>n+(c.data.length-2)/2,0),calls,entries});
}
const ids=groups.flatMap(g=>g.tokenIds);
assert(ids.length===1006&&new Set(ids).size===1006&&!ids.includes(1)&&!ids.includes(2),'Incorrect remaining coverage');
assert(groups.reduce((n,g)=>n+g.callCount,0)===4024,'Incorrect call count');
const out={status:'unsigned_provisional_review_only',chainId:8453,owner,collection,atomicRequired:true,publicMintApproved:false,releasePlanSha256:p.releasePlanSha256,requiresVerifiedPilot:true,requiresFreshGasAndWalletLimits:true,requiresPerBatchApproval:true,finalAggregateVerificationRequired:true,groups};
await writeFile('/tmp/remaining-inventory-batches.json',JSON.stringify(out,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:out.status,groups:groups.length,editions:ids.length,calls:4024,firstGroup:groups[0].islands,subsequentMax:12,groupSizes:groups.map(g=>g.islands),firstGroupDigest:groups[0].callDigestSha256,limitations:['Provisional grouping; not measured wallet or gas limit.','No submission or public mint authorization.','Pilot and fresh per-batch preflight required.']}));
