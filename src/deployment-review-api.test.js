import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectBase} from '../api/deployment-review.js';
test('only fixed read-only Base calls, no wallet permission',async()=>{const calls=[];const a=await inspectBase(async(m,p)=>{calls.push(m);if(m==='eth_chainId')return '0x2105';if(m==='eth_getBalance'){assert.equal(p[0],'0xfc5708cb64604dcf6f62de5d63a051ed577e10c1');return '0x100000000';}if(m==='eth_estimateGas'){assert.equal(p[0].value,'0x0');assert.ok(p[0].data.length>50000);return '0x100';}return '0x2';});assert.deepEqual(calls,['eth_chainId','eth_getBalance','eth_estimateGas','eth_gasPrice']);assert.equal(a.executionFeeWei,'512');assert.equal(a.readOnly,true);});
test('wrong network fails closed',async()=>{await assert.rejects(inspectBase(async()=> '0x1'),/Wrong network/);});
