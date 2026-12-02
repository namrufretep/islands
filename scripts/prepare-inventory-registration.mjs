// Offline inventory registration review. No wallet access, transaction construction or broadcast.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {canonicalTokenId,CREATOR_ADDRESS,MAINNET_CHAIN_ID} from '../src/launch-config.js';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export function registrationReview(raw){
 const plan=JSON.parse(raw);
 if(plan.status!=='preparation_only'||plan.chain_id!==MAINNET_CHAIN_ID||plan.collection_address!==null||plan.creator!==CREATOR_ADDRESS||plan.reward_policy_status!=='candidate_not_activated')throw Error('Expected unreleased reward inventory');
 if(!Array.isArray(plan.editions)||plan.editions.length!==plan.prepared_editions||plan.prepared_editions!==2*plan.prepared_islands||plan.prepared_islands<plan.target_islands)throw Error('Incomplete artwork target');
 const seen=new Set(),pairs=new Map();
 const registrations=plan.editions.map(e=>{
  const id=/^(\d{6})-([NS])$/.exec(e.artwork_id);
  if(!id||e.token_id!==canonicalTokenId(e.artwork_id)||seen.has(e.token_id)||e.release_status!=='not_released')throw Error('Invalid or duplicate edition');
  const south=id[2]==='S';
  if(e.orientation!==(south?'South-Up':'North-Up')||e.metadata_uri!=='https://islands-kappa.vercel.app/nft/'+e.artwork_id+'.json'||! /^[0-9a-f]{64}$/.test(e.image_sha256)||! /^[0-9a-f]{64}$/.test(e.metadata_sha256)||/^0+$/.test(e.image_sha256))throw Error('Invalid metadata identity');
  seen.add(e.token_id);pairs.set(id[1],(pairs.get(id[1])||0)+1);
  return {tokenId:e.token_id,artworkId:e.artwork_id,region:e.region,metadataSha256:e.metadata_sha256,registration:{function:'registerEdition',args:[Number(id[1]),south,e.metadata_uri,'0x'+e.image_sha256]}};
 }).sort((a,b)=>a.tokenId-b.tokenId);
 if(pairs.size!==plan.prepared_islands||[...pairs.values()].some(n=>n!==2))throw Error('Incomplete orientation pairs');
 return {status:'review_only_not_authorized',chainId:MAINNET_CHAIN_ID,creator:CREATOR_ADDRESS,collectionAddress:null,releasePlanSha256:sha(raw),islands:pairs.size,editions:registrations.length,registeredOnchain:0,registrationOnly:true,randomAllocation:'not_selected',publicMintApproved:false,registrations};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const [input,output]=process.argv.slice(2);
 if(!input||!output)throw Error('Usage: node scripts/prepare-inventory-registration.mjs RELEASE-PLAN.json REVIEW.json');
 const result=registrationReview(readFileSync(input));
 writeFileSync(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
 console.log('Prepared registration review for '+result.editions+' editions. No transactions sent.');
}
