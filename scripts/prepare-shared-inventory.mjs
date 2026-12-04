import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {keccak256,stringToHex} from 'viem';
import {registrationReview} from './prepare-inventory-registration.mjs';
import {DIRECT_KEY_PRICE} from '../src/launch-config.js';

// Offline review only. No provider, wallet, signing or submission.
export function sharedInventoryReview(raw){
 const review=registrationReview(raw);
 const regions=new Map(), pairs=new Map();
 const entries=review.registrations.map(e=>{
  const label=e.region;
  if(typeof label!=='string'||!label.trim()||label!==label.trim()||label.length>100)throw Error('Missing or invalid exact region label');
  const region=keccak256(stringToHex(label));
  if(/^0x0+$/.test(region))throw Error('Reserved global pool key');
  const island=e.registration.args[0];
  if(pairs.has(island)&&pairs.get(island)!==label)throw Error('Orientation regions differ');
  pairs.set(island,label);
  const old=regions.get(label)||{region,label,tokenIds:[]};
  old.tokenIds.push(e.tokenId);regions.set(label,old);
  return {tokenId:e.tokenId,artworkId:e.artworkId,regionLabel:label,region,
   randomEligible:true,registration:e.registration,
   configuration:[
    {function:'setEditionRegion',args:[e.tokenId,region]},
    {function:'setRandomEligibility',args:[e.tokenId,true]},
    {function:'setMintOffer',args:[e.tokenId,e.registration.args[2],DIRECT_KEY_PRICE.toString()]}
   ]};
 });
 if(new Set([...regions.values()].map(x=>x.region)).size!==regions.size)throw Error('Region collision');
 return {status:'review_only_not_authorized',chainId:review.chainId,collectionAddress:null,
  creator:review.creator,releasePlanSha256:review.releasePlanSha256,editions:entries.length,
  discoveryExpected:entries.length,destinationExpected:entries.length,directOnly:0,
  regionalExpected:[...regions.values()].map(r=>({...r,count:r.tokenIds.length})),
  publicMintApproved:false,registeredOnchain:0,entries};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const [input,output]=process.argv.slice(2);
 if(!input||!output)throw Error('Usage: node scripts/prepare-shared-inventory.mjs RELEASE-PLAN.json REVIEW.json');
 const plan=sharedInventoryReview(readFileSync(input));
 writeFileSync(output,JSON.stringify(plan,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({editions:plan.editions,discovery:plan.discoveryExpected,destination:plan.destinationExpected,directOnly:plan.directOnly,regions:plan.regionalExpected.map(({label,count})=>({label,count})),status:plan.status}));
}
