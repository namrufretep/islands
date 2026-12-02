import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {planRegistrationBatches} from '../scripts/plan-registration-batches.mjs';
import {inspectRegistrationBatchCapability} from './registration-batch-capability.js';
import {CREATOR_ADDRESS} from './launch-config.js';
import {expectedEditions} from './review-inventory-test-helper.js';
const raw=()=>readFileSync(new URL('../public/launch/release-plan.json',import.meta.url));
test('batch review preserves all token IDs and orientation pairs without authorizing registration',()=>{
 for(const size of [2,24,48]){
  const p=planRegistrationBatches(raw(),size);
  assert.equal(p.registrations,expectedEditions);
  assert.equal(p.batchCount,Math.ceil(expectedEditions/size));
  assert.equal(p.collectionAddress,null);assert.equal(p.publicMintApproved,false);
  const items=p.batches.flatMap(x=>x.registrations);
  assert.equal(new Set(items.map(x=>x.tokenId)).size,expectedEditions);
  for(const b of p.batches){assert.ok(b.editionCount<=size);assert.equal(b.editionCount%2,0);}
 }
 for(const size of [0,3,50,24.5])assert.throws(()=>planRegistrationBatches(raw(),size));
});
test('probe only reads account, chain and capabilities; ready never authorizes upgrade',async()=>{
 for(const status of ['supported','ready','unsupported','unknown']){
  const methods=[];
  const provider={request:async({method,params})=>{
   methods.push(method);
   if(method==='eth_chainId')return '0x2105';
   if(method==='eth_accounts')return [CREATOR_ADDRESS];
   assert.equal(method,'wallet_getCapabilities');assert.deepEqual(params,[CREATOR_ADDRESS,['0x2105']]);
   return {'0x2105':{atomic:{status}}};
  }};
  const result=await inspectRegistrationBatchCapability(provider);
  assert.equal(result.atomic,status==='supported');
  assert.deepEqual(methods,['eth_chainId','eth_accounts','wallet_getCapabilities']);
 }
});
test('probe refuses wrong network/account and missing wallet support',async()=>{
 await assert.rejects(inspectRegistrationBatchCapability({request:async()=> '0x1'}));
 await assert.rejects(inspectRegistrationBatchCapability({request:async({method})=>method==='eth_chainId'?'0x2105':[]}));
 const result=await inspectRegistrationBatchCapability({request:async({method})=>{
  if(method==='eth_chainId')return '0x2105';
  if(method==='eth_accounts')return [CREATOR_ADDRESS];
  throw Error('unsupported');
 }});
 assert.equal(result.atomic,false);assert.equal(result.status,'unavailable');
});
