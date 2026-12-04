import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeBatchId,submitReviewedGroup} from '../public/inventory-group-review/wallet-response.js';
test('standard and documented MetaMask response shapes accepted without assuming client id',()=>{
 assert.equal(normalizeBatchId({id:'0xabc'}),'0xabc');assert.equal(normalizeBatchId({batchId:'0xdef',status:'pending'}),'0xdef');
 assert.throws(()=>normalizeBatchId({id:'a',batchId:'b'}));assert.throws(()=>normalizeBatchId({status:'pending'}));assert.throws(()=>normalizeBatchId({batchId:'\n'}));
});
function fixture(result){
 const m=new Map();let sends=0;
 const storage={getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
 const provider={request:async()=>{sends++;assert.ok(storage.getItem('lock'));if(result instanceof Error)throw result;return result;}};
 return {provider,storage,lockKey:'lock',confirmed:true,preflight:async()=>{},request:{method:'wallet_sendCalls',params:[{version:'2.0.0',chainId:'0x2105',atomicRequired:true,from:'0xfc5708cb64604dcf6f62de5d63a051ed577e10c1',calls:[{to:'0x2121444f90756f6de90098d361294083522435a9',value:'0x0',data:'0x1234'}]}]},sends:()=>sends};
}
test('future group stores actual wallet ID, rejects replay and unknown outcomes',async()=>{
 const f=fixture({batchId:'0xdef'});assert.equal(await submitReviewedGroup(f),'0xdef');assert.equal(JSON.parse(f.storage.getItem('lock')).id,'0xdef');await assert.rejects(submitReviewedGroup(f));assert.equal(f.sends(),1);
 const u=fixture({unknown:true});await assert.rejects(submitReviewedGroup(u));assert.ok(u.storage.getItem('lock'));await assert.rejects(submitReviewedGroup(u));assert.equal(u.sends(),1);
});
test('failed preflight and missing consent never submit; only explicit rejection clears lock',async()=>{
 const f=fixture({id:'x'});await assert.rejects(submitReviewedGroup({...f,confirmed:false}));await assert.rejects(submitReviewedGroup({...f,preflight:async()=>{throw Error('changed state');}}));assert.equal(f.sends(),0);
 const r=fixture(Object.assign(Error('rejected'),{code:4001}));await assert.rejects(submitReviewedGroup(r));assert.equal(r.storage.getItem('lock'),null);
});
