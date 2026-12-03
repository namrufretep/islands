import {readFile,writeFile} from 'node:fs/promises';
import {rewardClients} from '../server/reward-evidence.js';
import {verifyClosedRewardDeployment} from '../server/reward-deployment-verification.js';
const [manifestPath,manifestSha256,txHash,verifier,output]=process.argv.slice(2);
if(!output)throw Error('Usage: node scripts/verify-reward-deployment.mjs REVIEW.json REVIEW_SHA256 TX_HASH VERIFIER OUTPUT.json');
const manifestBytes=await readFile(manifestPath);
const result=await verifyClosedRewardDeployment({
 clients:rewardClients(process.env.ISLANDS_BASE_RPC_A,process.env.ISLANDS_BASE_RPC_B),
 manifest:JSON.parse(manifestBytes.toString()),manifestBytes,manifestSha256,txHash,verifier,readDelayMs:750
});
await writeFile(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(result,null,2));
// This is evidence of closed state, NOT approval to turn on mint.
