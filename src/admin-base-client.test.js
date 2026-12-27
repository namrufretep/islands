import test from 'node:test';
import assert from 'node:assert/strict';
import {custom} from 'viem';
import {ADMIN_BASE_RPC_URLS,createAdminBaseClient} from './admin-base-client.js';

function fakeTransport(failures=[]){
 const calls=[];
 const make=(url,options)=>{
  assert.deepEqual(options,{retryCount:0,timeout:8000});
  return custom({request:async({method})=>{
   calls.push([url,method]);
   if(failures.includes(url))throw Error('HTTP request failed.');
   assert.equal(method,'eth_chainId');
   return '0x2105';
  }},{retryCount:0});
 };
 return {make,calls};
}
test('administrator Base client uses two distinct bounded public endpoints and succeeds on the primary',async()=>{
 assert.deepEqual(ADMIN_BASE_RPC_URLS,['https://base.publicnode.com','https://mainnet.base.org']);
 const {make,calls}=fakeTransport();
 assert.equal(await createAdminBaseClient(make).getChainId(),8453);
 assert.deepEqual(calls,[[ADMIN_BASE_RPC_URLS[0],'eth_chainId']]);
});
test('administrator Base client falls back if the first RPC request fails',async()=>{
 const {make,calls}=fakeTransport([ADMIN_BASE_RPC_URLS[0]]);
 assert.equal(await createAdminBaseClient(make).getChainId(),8453);
 assert.deepEqual(calls,ADMIN_BASE_RPC_URLS.map(url=>[url,'eth_chainId']));
});
test('administrator Base client fails closed if both public RPCs fail',async()=>{
 const {make,calls}=fakeTransport(ADMIN_BASE_RPC_URLS);
 await assert.rejects(createAdminBaseClient(make).getChainId());
 assert.deepEqual(calls,ADMIN_BASE_RPC_URLS.map(url=>[url,'eth_chainId']));
});
