import test from 'node:test';
import assert from 'node:assert/strict';
import {rewardCountdown} from './reward-countdown.js';
test('every completed paid artwork advances the countdown, including either orientation',()=>{
 assert.deepEqual(rewardCountdown(0n,1n),{round:1n,completed:0,remaining:100,target:100n});
 assert.deepEqual(rewardCountdown(73n,1n),{round:1n,completed:73,remaining:27,target:100n});
 assert.equal(rewardCountdown(99n,1n).remaining,1);
 assert.deepEqual(rewardCountdown(100n,2n),{round:2n,completed:0,remaining:100,target:200n});
 assert.equal(rewardCountdown(199n,2n).remaining,1);
 assert.equal(rewardCountdown(200n,3n).remaining,100);
});
test('inconsistent or invalid chain counters cannot produce a countdown',()=>{
 for(const [paid,round] of [[100n,1n],[0n,0n],[-1n,1n],[99,1n],[99n,2n]])assert.throws(()=>rewardCountdown(paid,round));
});
