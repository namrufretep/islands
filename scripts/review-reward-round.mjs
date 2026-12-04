import {readFile,writeFile} from 'node:fs/promises';
import {rewardClients} from '../server/reward-evidence.js';
import {loadVerifierPolicy,independentlyReviewRound} from '../server/reward-verifier-review.js';
const [policyFile,policyDigest,round,publishedFile,out]=process.argv.slice(2);
if(!out)throw Error('Usage: node scripts/review-reward-round.mjs POLICY.json PINNED_POLICY_SHA256 ROUND PUBLISHED.json OUTPUT.json');
const policyBytes=await readFile(policyFile);
const policy=loadVerifierPolicy(policyBytes,policyDigest);
const published=JSON.parse(await readFile(publishedFile,'utf8'));
const result=await independentlyReviewRound({clients:rewardClients(process.env.ISLANDS_BASE_RPC_A,process.env.ISLANDS_BASE_RPC_B),policy,round,published});
await writeFile(out,JSON.stringify({...published,review:result,policyText:policyBytes.toString('utf8')},null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(result,null,2));
// The proposal is unsigned. Independent operators must separately inspect it.
// No private key, wallet access, transaction signing or broadcast.
