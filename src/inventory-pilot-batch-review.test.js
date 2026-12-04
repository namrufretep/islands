import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {buildPilotRequest,inspectPilotBatchStatus,OWNER} from '../public/inventory-pilot-review/batch-review.js';
const sha=async b=>createHash('sha256').update(b).digest('hex');
test('review builds exact atomic EIP-5792 request without contacting wallet',async()=>{
 const p=await buildPilotRequest(sha);assert.equal(p.method,'wallet_sendCalls');
 const x=p.params[0];assert.equal(x.version,'2.0.0');assert.equal(x.from,OWNER);assert.equal(x.chainId,'0x2105');assert.equal(x.atomicRequired,true);assert.equal(x.calls.length,8);assert.ok(x.calls.every(c=>c.value==='0x0'));
});
test('batch receipt status is never treated as independent release approval',()=>{
 const r={chainId:'0x2105',atomic:true,status:200,receipts:[{status:'0x1',transactionHash:'0x'+'ab'.repeat(32)}]};
 assert.equal(inspectPilotBatchStatus(r).status,'reported_success_requires_dual_rpc_verification');
 assert.equal(inspectPilotBatchStatus({...r,atomic:false}).status,'unverified');
 assert.equal(inspectPilotBatchStatus({...r,status:100}).status,'pending');
 assert.equal(inspectPilotBatchStatus({...r,status:500}).status,'failed_or_unknown');
 assert.equal(inspectPilotBatchStatus({...r,receipts:[]}).status,'unverified');
});
