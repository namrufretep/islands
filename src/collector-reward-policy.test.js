import test from 'node:test';
import assert from 'node:assert/strict';
import {proposedMintSplit,proposedPoolShares,REWARD_ROUND_PAID_MINTS} from './collector-reward-policy.js';
test('proposal uses the amount actually paid and conserves token atoms',()=>{assert.equal(REWARD_ROUND_PAID_MINTS,100);for(const n of [0n,1n,17n,187500n,375000n,562500n,500000n,750000n,2n**256n-1n]){const s=proposedMintSplit(n);assert.equal(s.creator+s.pool,n);assert.equal(s.pool,n*15n/100n);}});
test('proposed prizes follow exact 60/25/10/3/2 schedule with carry for unused ranks',()=>{assert.deepEqual(proposedPoolShares(7500000n),{prizes:[4500000n,1875000n,750000n,225000n,150000n],carry:0n});for(let i=0;i<=5;i++){const p=proposedPoolShares(123n,i);assert.equal(p.prizes.reduce((a,b)=>a+b,0n)+p.carry,123n);}});
