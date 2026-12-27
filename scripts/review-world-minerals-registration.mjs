import {createPublicClient,http,parseAbi,keccak256,stringToHex,formatUnits} from 'viem';
import {base} from 'viem/chains';
import {readFileSync,writeFileSync} from 'node:fs';
import {OWNER_RELEASE_PIN as pin} from '../src/flexible-owner-release.js';
import {CREATOR_ADDRESS,canonicalTokenId} from '../src/launch-config.js';
import {USDC_ASSET} from '../src/usdc-payment.js';
import {flexibleAbi} from '../src/flexible-checkout.js';
const urls=['https://mainnet.base.org','https://base.publicnode.com'],clients=urls.map(url=>createPublicClient({chain:base,transport:http(url,{timeout:35000,retryCount:3})}));
const extra=parseAbi(['function issuedCount() view returns(uint256)','function reservedEdition(uint256) view returns(bool)']);
const zero='0x'+'00'.repeat(32);
const tips=await Promise.all(clients.map(c=>c.getBlock({blockTag:'finalized'}))),at=tips.reduce((a,b)=>a.number<b.number?a:b).number;
const same=(a,b)=>a.toLowerCase()===b.toLowerCase();
const approval=JSON.parse(readFileSync('data/collections/next-000505-000529/review/approval.json','utf8'));
const observations=await Promise.all(clients.map(async(c,i)=>{
 if(await c.getChainId()!==8453)throw Error('Wrong chain');
 const block=await c.getBlock({blockNumber:at}),code=await c.getBytecode({address:pin.collection,blockNumber:at});
 if(!code||!same(keccak256(code),pin.collectionCodeHash))throw Error('Wrong deployed collection runtime');
 const cr=(fn,args=[],abi=flexibleAbi)=>c.readContract({address:pin.collection,abi,functionName:fn,args,blockNumber:at});
 const [owner,creator,key,pool,paid,random,pending,available,issued,payment]=await Promise.all([cr('owner'),cr('CREATOR'),cr('KEY'),cr('rewardPool'),cr('keyMintEnabled'),cr('randomMintEnabled'),cr('pendingDraws'),cr('availableInPool',[zero]),cr('issuedCount',[],extra),cr('payments',[USDC_ASSET.address])]);
 if(!same(owner,CREATOR_ADDRESS)||!same(creator,CREATOR_ADDRESS)||!same(key,pin.asset.address)||!same(pool,pin.pool))throw Error('Unexpected ownership or collection binding');
 const slots=[];
 for(let offset=0;offset<approval.editions.length;offset+=12){
 const group=approval.editions.slice(offset,offset+12);
 const calls=group.flatMap(e=>['editions','mintOffers','reservedEdition'].map(functionName=>({address:pin.collection,abi:functionName==='reservedEdition'?extra:flexibleAbi,functionName,args:[BigInt(canonicalTokenId(e.id))]})));
 const records=await c.multicall({contracts:calls,allowFailure:false,blockNumber:at});
 group.forEach((e,j)=>{const [meta,image]=records[j*3], [listed,uri]=records[j*3+1],reserved=records[j*3+2];const expectedUri='https://islands-kappa.vercel.app/nft/'+e.id+'.json';
 const empty=meta===zero&&image===zero&&!listed&&!uri&&!reserved;
 const exact=same(meta,keccak256(stringToHex(expectedUri)))&&same(image,'0x'+e.sha256);
 slots.push({id:e.id,token:canonicalTokenId(e.id),empty,exact,listed,reserved,metadataHash:meta,imageSha256:image});});
 }
 if((await c.getBlock({blockNumber:at})).hash!==block.hash)throw Error('Block changed');
 return {rpc:urls[i],block:String(at),blockHash:block.hash,owner,collection:pin.collection,paid,random,pending:String(pending),available:String(available),issued:String(issued),usdcEnabled:payment[0],usdcPrices:payment.slice(1).map(n=>formatUnits(n,6)),emptySlots:slots.filter(x=>x.empty).length,exactRegistered:slots.filter(x=>x.exact).length,slots};
}));
const [a,b]=observations;const {rpc:_a,...x}=a,{rpc:_b,...y}=b;
if(JSON.stringify(x)!==JSON.stringify(y))throw Error('Independent Base RPCs disagree');
const report={...x,providers:urls,checkedAt:new Date().toISOString(),safeToRegister:a.paid===false&&a.random===false&&a.pending==='0'&&a.emptySlots===50,transactionSent:false};
writeFileSync('base-registration-snapshot.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({...report,slots:undefined},null,2));
if(report.emptySlots!==50)throw Error('One or more new slots are not empty; do not revise registered artwork');
