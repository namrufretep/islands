import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {registrationReview} from './prepare-inventory-registration.mjs';

// Review-only grouping, not executable wallet requests. No ownership changes.
export function planRegistrationBatches(raw, size=24){
 if(!Number.isSafeInteger(size)||size<2||size>48||size%2!==0)throw Error('Use an even batch size from 2 to 48');
 const review=registrationReview(raw);
 const entries=review.registrations;
 for(let i=0;i<entries.length;i+=2){
  const [north,south]=entries.slice(i,i+2);
  if(!north||!south||north.registration.args[0]!==south.registration.args[0]||
     north.registration.args[1]!==false||south.registration.args[1]!==true)
    throw Error('Non-canonical island pair');
 }
 const batches=[];
 for(let i=0;i<entries.length;i+=size){
  const group=entries.slice(i,i+size);
  batches.push({number:batches.length+1,editionCount:group.length,firstTokenId:group[0].tokenId,
    lastTokenId:group.at(-1).tokenId,registrations:group});
 }
 return {status:'review_only_not_authorized',chainId:review.chainId,creator:review.creator,
  collectionAddress:null,releasePlanSha256:review.releasePlanSha256,
  registrations:entries.length,batchSize:size,batchCount:batches.length,
  estimatedConfirmationsIfOneAtomicBatchPerApproval:batches.length,
  registeredOnchain:0,publicMintApproved:false,
  requirements:['Independent deployment approval and verified deployed address',
    'Exact owner and verified closed mint state',
    'Already-supported atomic wallet batches on Base; no automatic account upgrade',
    'Verify gas and wallet limits on a small pilot first',
    'Recheck each registration against two RPCs before submission and after receipt'],
  batches};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const [input,output,size]=process.argv.slice(2);
 if(!input||!output)throw Error('Usage: node scripts/plan-registration-batches.mjs RELEASE-PLAN.json REVIEW.json [EVEN_BATCH_SIZE]');
 const result=planRegistrationBatches(readFileSync(input),size===undefined?24:Number(size));
 writeFileSync(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({registrations:result.registrations,batches:result.batchCount,batchSize:result.batchSize,status:result.status}));
}
