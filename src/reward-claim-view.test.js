import test from 'node:test';
import assert from 'node:assert/strict';
import {canClaimReward} from './reward-claim-view.js';
import {CREATOR_ADDRESS} from './launch-config.js';
test('only noncreator connected wallets with positive claimable onchain balance may claim',()=>{
 const winner='0x0000000000000000000000000000000000000001';
 assert.equal(canClaimReward(winner,1n),true);
 assert.equal(canClaimReward(winner,0n),false);
 assert.equal(canClaimReward(winner,-1n),false);
 assert.equal(canClaimReward(winner,'1'),false);
 assert.equal(canClaimReward(CREATOR_ADDRESS,100n),false);
 assert.equal(canClaimReward('',100n),false);
});
