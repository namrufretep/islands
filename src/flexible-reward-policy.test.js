import test from 'node:test';
import assert from 'node:assert/strict';
import {rewardPolicyDraft} from './flexible-reward-policy-view.js';
test('valid next-round reward policy including ten winners and paused contributions',()=>{
 assert.deepEqual(rewardPolicyDraft('15','100','60,25,10,3,2'),{bps:1500,target:100,shares:[6000,2500,1000,300,200]});
 assert.deepEqual(rewardPolicyDraft('0','50','10,10,10,10,10,10,10,10,10,10'),{bps:0,target:50,shares:Array(10).fill(1000)});
 for(const args of [['101','100','100'],['15','0','100'],['15','100','60,39'],['15','100','100,0'],['15','100','10,10,10,10,10,10,10,10,10,5,5']])assert.throws(()=>rewardPolicyDraft(...args));
});
