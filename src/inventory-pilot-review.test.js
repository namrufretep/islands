import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {exactPilotCalls,verifyPilotCalls,COLLECTION} from '../public/inventory-pilot-review/pilot.js';
const sha=async b=>createHash('sha256').update(b).digest('hex');
test('exact unsigned pilot matches independently generated digest',async()=>{
 const calls=exactPilotCalls();assert.equal(calls.length,8);assert.ok(calls.every(c=>c.to===COLLECTION&&c.value==='0x0'));
 assert.equal(await verifyPilotCalls(calls,sha),true);
 await assert.rejects(verifyPilotCalls(calls.slice(1),sha));
 await assert.rejects(verifyPilotCalls([{...calls[0],value:'0x1'},...calls.slice(1)],sha));
});
