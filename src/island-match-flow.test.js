import test from 'node:test';
import assert from 'node:assert/strict';
import {collectIslandSignals} from './island-match-flow.js';
test('one action collects both independent sources',async()=>{
 const data=await collectIslandSignals({profile:async()=>({bio:'art',activity:'music'}),pfp:async()=>({palette:['blue'],fid:'42'})});
 assert.deepEqual(data,{bio:'art',activity:'music',palette:['blue'],seed:'42',profileOK:true,pfpOK:true});
});
test('partial failures keep only actual available signals',async()=>{
 const fail=()=>{throw Error('unavailable')};
 const data=await collectIslandSignals({profile:fail,pfp:async()=>({palette:['green']})},{bio:'garden'});
 assert.equal(data.profileOK,false);assert.equal(data.pfpOK,true);assert.equal(data.bio,'garden');assert.deepEqual(data.palette,['green']);
 const empty=await collectIslandSignals({profile:fail,pfp:fail});
 assert.deepEqual(empty,{bio:'',activity:'',palette:[],seed:'',profileOK:false,pfpOK:false});
});
