import test from 'node:test';
import assert from 'node:assert/strict';
import {isRandomQueueBlocked,randomMintBlockReason,readRandomQueueSnapshot,canAllocateBlockedQueue,sameAllocationReview} from './random-queue.js';
const draw={id:14n,sequence:618076n,expiresAt:4600n,payer:'0x'+'11'.repeat(20),recipient:'0x'+'22'.repeat(20),paymentToken:'0x'+'33'.repeat(20),region:'0x'+'00'.repeat(32),price:70000n,word:123n,ready:true};
function read(overrides={}){
 const values={pendingDraws:1n,admissionClosesAt:1060n,nextDraw:14n,getDraw:draw,entropyRequestStatus:1,...overrides};
 return async(name,args=[])=>{if(name==='getDraw'||name==='entropyRequestStatus')assert.deepEqual(args,[14n]);if(!Object.hasOwn(values,name))throw Error('unexpected read');return values[name];};
}
test('empty queue is open, including after last admission time',async()=>{
 const q=await readRandomQueueSnapshot(read({pendingDraws:0n,admissionClosesAt:0n,nextDraw:15n}),4601n);
 assert.equal(q.blocked,false);assert.equal(q.draw,null);assert.equal(canAllocateBlockedQueue(q),false);
});
test('Draw #14 incident: closed admission and ready FIFO head may be allocated without a claim',async()=>{
 const q=await readRandomQueueSnapshot(read(),1060n);assert.equal(q.blocked,true);assert.equal(canAllocateBlockedQueue(q),true);
 assert.equal(sameAllocationReview(q,await readRandomQueueSnapshot(read(),1080n)),true);
 assert.equal(sameAllocationReview(q,{...q,draw:{...q.draw,recipient:draw.payer}}),false);
 assert.equal(sameAllocationReview(q,{...q,draw:{...q.draw,word:1n}}),false);
 assert.equal(sameAllocationReview(q,{...q,head:15n}),false);
});
test('before admission closes, only the full queue is blocked',async()=>{
 const q=await readRandomQueueSnapshot(read(),1059n);
 assert.equal(q.blocked,false);assert.equal(canAllocateBlockedQueue(q),false);
 assert.equal(isRandomQueueBlocked(16n,1060n,1059n),true);
 const full=await readRandomQueueSnapshot(read({pendingDraws:16n}),1059n);assert.equal(canAllocateBlockedQueue(full),true);
});
test('unready, expired or failed callback is not an allocation or cancellation',async()=>{
 for(const oracle of [1,3,undefined]){
  const q=await readRandomQueueSnapshot(read({getDraw:{...draw,ready:false},entropyRequestStatus:oracle}),5000n);assert.equal(q.blocked,true);assert.equal(canAllocateBlockedQueue(q),false);
 }
});
test('inconsistent or unverifiable queue fails closed',async()=>{
 await assert.rejects(readRandomQueueSnapshot(read({getDraw:{...draw,id:15n}}),1060n),/head/);
 await assert.rejects(readRandomQueueSnapshot(read({pendingDraws:17n}),1060n),/state/);
 await assert.rejects(readRandomQueueSnapshot(read({admissionClosesAt:0n}),1060n),/state/);
});
test('collector error distinguishes own request, global block, disabled switch and exhausted pool',()=>{
 const s={active:true,count:100n,pending:0n,totalPending:1n,admissionClosesAt:1060n,now:1059n};
 assert.equal(randomMintBlockReason(s),null);
 assert.match(randomMintBlockReason({...s,pending:14n}),/earlier request/);
 assert.match(randomMintBlockReason({...s,now:1060n}),/shared draw queue/);
 assert.match(randomMintBlockReason({...s,active:false}),/closed/);
 assert.match(randomMintBlockReason({...s,count:1n}),/no edition/);
});
