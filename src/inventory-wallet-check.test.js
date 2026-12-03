import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectBatchCapability} from '../public/inventory-wallet-check/probe.js';
const creator='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1';
const fixture=(status,chain='0x2105',account=creator)=>{
 const calls=[];return {calls,provider:{request:async x=>{calls.push(x.method);switch(x.method){case 'eth_chainId':return chain;case 'eth_accounts':return [account];case 'wallet_getCapabilities':return {'0x2105':{atomic:{status}}};default:throw Error('unexpected request');}}}};
};
test('inventory wallet check only uses read-only methods and distinguishes ready from supported',async()=>{
 for(const status of ['supported','ready','unsupported','unknown']){
  const f=fixture(status);const r=await inspectBatchCapability(f.provider);
  assert.equal(r.atomic,status==='supported');assert.deepEqual(f.calls,['eth_chainId','eth_accounts','wallet_getCapabilities']);
 }
});
test('wrong wallet or chain cannot reach capability query',async()=>{
 for(const f of [fixture('supported','0x1'),fixture('supported','0x2105','0x'+'1'.repeat(40))]){
  await assert.rejects(inspectBatchCapability(f.provider));assert.ok(!f.calls.includes('wallet_getCapabilities'));
 }
});
test('hung capability request fails closed',async()=>{
 const f=fixture('supported');const p={request:x=>x.method==='wallet_getCapabilities'?new Promise(()=>{}):f.provider.request(x)};
 assert.equal((await inspectBatchCapability(p,{timeout:10})).atomic,false);
});
