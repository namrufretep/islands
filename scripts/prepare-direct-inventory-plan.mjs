// Provisional read-only plan. Does not authorize larger wallet executions.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {parseAbi,encodeFunctionData,keccak256,stringToHex} from 'viem';
const sha=x=>createHash('sha256').update(x).digest('hex');
const assert=(x,m)=>{if(!x)throw Error(m);};
const p=JSON.parse(await readFile('/tmp/batches/remaining-inventory-batches.json'));
const compatibility=JSON.parse(await readFile('/tmp/compat/wallet-batch-compatibility.json'));
assert(p.publicMintApproved===false&&p.collection==='0x2121444f90756f6de90098d361294083522435a9','Wrong inventory');
assert(compatibility.status==='read_only_compatibility_not_transaction_approval'&&compatibility.results.length===2&&compatibility.results.every(r=>r.tests.some(t=>t.calls===128&&t.simulation==='pass')),'Missing simulation evidence');
const entries=p.groups.flatMap(g=>g.entries);
assert(entries.length===1006&&new Set(entries.map(e=>e.tokenId)).size===1006,'Incomplete inventory');
const existingCalls=p.groups.flatMap(g=>{assert(sha(JSON.stringify(g.calls))===g.callDigestSha256,'Source digest changed');return g.calls;});
assert(existingCalls.length===4024,'Incomplete source calls');
const abi=parseAbi(['function registerEdition(uint256,bool,string,bytes32)','function setEditionRegion(uint256,bytes32)','function setRandomEligibility(uint256,bool)','function setMintOffer(uint256,string,uint256)']);
const groups=[];
let cursor=0;
while(cursor<entries.length){
 const size=cursor===0?8:32;
 const batch=entries.slice(cursor,cursor+size);
 const calls=batch.flatMap(e=>{
  const [island,south,uri,image]=e.registration.args,id=BigInt(e.tokenId);
  assert(e.region===keccak256(stringToHex(e.regionLabel))&&e.randomEligible===true,'Wrong regional mapping');
  return [['registerEdition',[BigInt(island),south,uri,image]],['setEditionRegion',[id,e.region]],['setRandomEligibility',[id,true]],['setMintOffer',[id,uri,750000n*10n**18n]]].map(([functionName,args])=>({to:p.collection,value:'0x0',data:encodeFunctionData({abi,functionName,args})}));
 });
 assert(JSON.stringify(calls)===JSON.stringify(existingCalls.slice(cursor*4,(cursor+batch.length)*4)),'Changed exact call data');
 groups.push({sequence:groups.length+1,islands:batch.length/2,tokenIds:batch.map(e=>e.tokenId),callCount:calls.length,callDigestSha256:sha(JSON.stringify(calls)),calls,entries:batch});cursor+=batch.length;
}
assert(groups[0].callDigestSha256==='56288560148215629f314fa0765b6a82b19038b2f7a385ea17367d5f8b4a9148'&&groups.length===33,'Unexpected grouping');
const out={status:'provisional_unsigned_plan_only',requiresSuccessfulFourIslandWalletExecution:true,requiresFreshGasAndWalletReview:true,publicMintApproved:false,collection:p.collection,owner:p.owner,releasePlanSha256:p.releasePlanSha256,groups};
await writeFile('/tmp/direct-inventory-plan.json',JSON.stringify(out,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:out.status,groups:groups.length,remainingEditions:entries.length,firstGroup:groups[0].islands,nextGroup:groups[1].islands,nextTokenIds:groups[1].tokenIds,nextDigest:groups[1].callDigestSha256,groupSizes:groups.map(g=>g.islands),limitations:['No execution authorization','Sixteen islands is provisional and depends on wallet review, gas, fresh state and fees','First four must be verified before larger groups']}));
