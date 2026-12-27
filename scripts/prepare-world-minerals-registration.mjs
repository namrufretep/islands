import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {encodeIslandBatch,flexibleAbi} from '../src/flexible-checkout.js';
import {OWNER_RELEASE_PIN as pin} from '../src/flexible-owner-release.js';
import {CREATOR_ADDRESS,canonicalTokenId} from '../src/launch-config.js';
import {mintRegionFor} from '../src/mint-regions.js';
import {decodeFunctionData,keccak256,stringToHex,toFunctionSelector} from 'viem';
const root='data/collections/next-000505-000529/review/',a=JSON.parse(readFileSync(root+'approval.json','utf8')),g=JSON.parse(readFileSync(root+'geography-validation.json','utf8'));
const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
if(a.editions.length!==50||g.length!==25||a.geographic_review_required.length||a.revision?.id!=='000520')throw Error('Geographic review incomplete');
const rows=g.map((c,i)=>{
 if(c.id!==String(i+505).padStart(6,'0'))throw Error('Unexpected island ID');
 const pair=['N','S'].map(d=>{const e=a.editions.find(x=>x.id===c.id+'-'+d);if(!e||sha('public'+e.image)!==e.sha256||sha('public'+e.image.replace(/\.png$/,'.json'))!==e.metadata_sha256)throw Error('Unexpected artwork bytes');
 const uri='https://islands-kappa.vercel.app/nft/'+e.id+'.json';
 const metadata=JSON.parse(readFileSync('public/nft/'+e.id+'.json','utf8'));
 if(metadata.image!=='https://islands-kappa.vercel.app'+e.image||metadata.properties.artwork_sha256!==e.sha256)throw Error('Unexpected NFT metadata');
 return {id:e.id,token:canonicalTokenId(e.id),imageSha256:'0x'+e.sha256,metadataUri:uri,metadataHash:keccak256(stringToHex(uri)),metadataFileSha256:sha('public/nft/'+e.id+'.json')};});
 return {islandId:Number(c.id),name:c.name,region:mintRegionFor({country:c.country,region:c.region,ocean:c.ocean,island:c.name}),northImageSha256:pair[0].imageSha256,southImageSha256:pair[1].imageSha256,editions:pair};
});
const batches=[rows.slice(0,16),rows.slice(16)].map((group,i)=>{
 const calldata=encodeIslandBatch(group);const decoded=decodeFunctionData({abi:flexibleAbi,data:calldata});if(decoded.functionName!=='registerIslandBatch'||decoded.args[0].length!==group.length)throw Error('Invalid batch');
 const tuple=group.map(r=>[r.islandId,keccak256(stringToHex(r.region)),r.northImageSha256,r.southImageSha256]);
 return {number:i+1,islands:group.map(r=>r.islandId),names:group.map(r=>r.name),editions:group.flatMap(r=>r.editions),tuple,calldata,calldataSha256:createHash('sha256').update(Buffer.from(calldata.slice(2),'hex')).digest('hex')};});
const plan={status:'unsigned_review_only',chainId:8453,collection:pin.collection,owner:CREATOR_ADDRESS,collectionCodeHash:pin.collectionCodeHash,required:'Both paid and random mint closed; pendingDraws=0. Verify slots and live simulation immediately before wallet submission. No funds except network gas. Never re-send unknown transaction.',approvalSha256:sha(root+'approval.json'),selectors:Object.fromEntries(['owner()','keyMintEnabled()','randomMintEnabled()','pendingDraws()','editions(uint256)','editionRegion(uint256)','randomEligible(uint256)'].map(s=>[s,toFunctionSelector(s).slice(2)])),batches};
mkdirSync('public/world-minerals-registration',{recursive:true});writeFileSync('public/world-minerals-registration/registration.json',JSON.stringify(plan,null,2)+'\n');console.log('Prepared two unsigned batches:',batches.map(b=>b.islands.length).join(' + '),'islands. No transaction sent.');
