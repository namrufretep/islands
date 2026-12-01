import test from 'node:test';
import assert from 'node:assert/strict';
import {parseDrawId,recoveryState,deriveProviderContribution} from './random-mint-recovery.js';
const account='0x0000000000000000000000000000000000000001';
const fixture={draw:{id:1n,payer:account,ready:false,expiresAt:100n},claim:[0n,account],account,id:1n,head:1n,status:1,now:100n,refund:0n};
test('request IDs reject invalid and overflow input',()=>{assert.equal(parseDrawId('12'),12n);for(const v of ['0','-1','1.5','0x1','1e3',(2n**256n).toString()])assert.throws(()=>parseDrawId(v));});
test('failed or unknown oracle status never exposes expiry',()=>{assert.equal(recoveryState(fixture).canExpire,true);assert.equal(recoveryState({...fixture,status:3}).canExpire,false);assert.equal(recoveryState({...fixture,status:3}).canRecover,true);assert.equal(recoveryState({...fixture,status:null}).canExpire,false);assert.equal(recoveryState({...fixture,head:2n}).canExpire,false);});
test('ready results can allocate but never refund; allocated claim belongs to payer',()=>{const s=recoveryState({...fixture,draw:{...fixture.draw,ready:true}});assert.equal(s.canAllocate,true);assert.equal(s.canExpire,false);assert.equal(s.canRecover,false);assert.equal(recoveryState({...fixture,draw:null,claim:[42n,account],refund:5n}).ownClaim,true);assert.equal(recoveryState({...fixture,account:'0x0000000000000000000000000000000000000002'}).canExpire,false);});

import {keccak256} from 'viem';
test('later published Pyth hash yields earlier same-chain contribution only',()=>{const later='0x'+'12'.repeat(32);assert.equal(deriveProviderContribution(later,10n,8n,5n),keccak256(keccak256(later)));assert.equal(deriveProviderContribution(later,10n,10n,5n),later);for(const args of [[later,10n,8n,9n],[later,7n,8n,5n],[later,10002n,1n,0n],['0x12',10n,8n,5n]])assert.throws(()=>deriveProviderContribution(...args));});
