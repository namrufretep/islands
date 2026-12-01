import {buildRewardEvidence,rewardClients} from '../server/reward-evidence.js';
import {writeFile} from 'node:fs/promises';
const env=process.env;
const round=process.argv[2],output=process.argv[3];
if(!round||!/^\d+$/.test(round)||!output)throw Error('Usage: node scripts/build-reward-evidence.mjs ROUND OUTPUT.json');
const result=await buildRewardEvidence({
 clients:rewardClients(env.ISLANDS_BASE_RPC_A,env.ISLANDS_BASE_RPC_B),
 collection:env.ISLANDS_REWARD_COLLECTION,pool:env.ISLANDS_REWARD_POOL,
 collectionCodeHash:env.ISLANDS_REWARD_COLLECTION_CODE_HASH,poolCodeHash:env.ISLANDS_REWARD_POOL_CODE_HASH,
 deploymentBlock:env.ISLANDS_REWARD_DEPLOYMENT_BLOCK,round,
 excluded:(env.ISLANDS_REWARD_EXCLUDED_WALLETS||'').split(',').map(s=>s.trim()).filter(Boolean)
});
await writeFile(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log(result.evidenceHash);
// Intentionally no signer, no transaction and no automatic finalization.
