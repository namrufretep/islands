// Scheduled, read-only chain scan; publishes evidence, never signs a transaction.
import {buildRewardEvidence,rewardClients} from '../server/reward-evidence.js';
import {loadVerifierPolicy,reviewRewardPackage} from '../server/reward-verifier-review.js';
import {nextRewardRound} from '../server/reward-round-selection.js';
const env=process.env;
if(env.ISLANDS_REWARD_PUBLISH_ENABLED!=='true'){console.log('Reward evidence publication disabled.');process.exit(0);}
const policyText=env.ISLANDS_REWARD_POLICY_JSON;
const policy=loadVerifierPolicy(Buffer.from(policyText||''),env.ISLANDS_REWARD_POLICY_SHA256);
const clients=rewardClients(env.ISLANDS_BASE_RPC_A,env.ISLANDS_BASE_RPC_B);
const round=await nextRewardRound({clients,policy});
if(!round){console.log('No completed round ready for approval.');process.exit(0);}
const origin=new URL(env.ISLANDS_REWARD_STORAGE_URL);
if(origin.protocol!=='https:'||origin.username||origin.password||origin.search||origin.hash||origin.pathname!=='/')throw Error('Storage origin must be HTTPS');
const key=env.ISLANDS_REWARD_STORAGE_WRITE_KEY;
if(!key)throw Error('Missing storage credential');
const object='reward-evidence/'+policy.pool+'/round-'+round+'.json';
const publicUrl=origin.origin+'/storage/v1/object/public/'+object;
const first=await fetch(publicUrl,{cache:'no-store',signal:AbortSignal.timeout(15000)});
if(first.ok){
 const existing=await first.json();
 // Rebuild and compare before reporting an existing object as correct.
 const recomputed=await buildRewardEvidence({...policy,clients,round});
 const review=reviewRewardPackage(policy,round,{evidence:existing.evidence,evidenceHash:existing.evidenceHash},recomputed);
 if(existing.policyText!==policyText||JSON.stringify(existing.review)!==JSON.stringify(review))throw Error('Existing publication policy or review mismatch');
 console.log('Existing publication verified:',review.evidenceHash);process.exit(0);
}
if(first.status!==404&&first.status!==400)throw Error('Storage read unavailable');
const published=await buildRewardEvidence({...policy,clients,round});
const recomputed=await buildRewardEvidence({...policy,clients,round});
const review=reviewRewardPackage(policy,round,published,recomputed);
const bundle={...published,review,policyText};
const body=JSON.stringify(bundle);
if(Buffer.byteLength(body)>3000000)throw Error('Evidence exceeds configured publication limit; use reviewed manual fallback');
const uploaded=await fetch(origin.origin+'/storage/v1/object/'+object,{method:'POST',headers:{Authorization:'Bearer '+key,apikey:key,'Content-Type':'application/json','x-upsert':'false','cache-control':'60'},body,signal:AbortSignal.timeout(30000)});
if(!uploaded.ok)throw Error('Evidence publication failed: '+uploaded.status);
const check=await fetch(publicUrl,{cache:'no-store',signal:AbortSignal.timeout(15000)});
if(!check.ok||JSON.stringify(await check.json())!==body)throw Error('Published evidence does not match');
console.log('Published unsigned round '+round+' evidence '+review.evidenceHash);
