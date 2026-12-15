import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeFunctionData,encodeFunctionData,stringToHex} from 'viem';
import {flexibleAbi} from './flexible-checkout.js';
import {BUILDER_CODE,BUILDER_DATA_SUFFIX,paidMintCalldata,paidBatchAttribution} from './builder-attribution.js';
test('exact owner-supplied ERC-8021 schema 0 suffix',()=>{
 assert.equal(BUILDER_DATA_SUFFIX,stringToHex(BUILDER_CODE)+'0b00'+'8021'.repeat(8));
 assert.equal((BUILDER_DATA_SUFFIX.length-2)/2,29);
});
test('all paid modes preserve exact ABI args and append suffix once',()=>{
 const token='0x'+'11'.repeat(20),account='0x'+'22'.repeat(20),region='0x'+'00'.repeat(32),metadata='0x'+'33'.repeat(32);
 for(const [functionName,args] of [['mintWithToken',[1n,token,190000n,metadata,account]],['requestRandomMint',[token,region,account,70000n]],['requestRandomMint',[token,metadata,account,130000n]]]){
  const data=encodeFunctionData({abi:flexibleAbi,functionName,args}),p={action:'mint',data};
  const tagged=paidMintCalldata({usdcMint:true},p);
  assert.equal(tagged,data+BUILDER_DATA_SUFFIX.slice(2));
  assert.deepEqual(decodeFunctionData({abi:flexibleAbi,data:tagged}),decodeFunctionData({abi:flexibleAbi,data}));
  assert.throws(()=>paidMintCalldata({usdcMint:true},{...p,data:tagged}),/already present/);
  assert.equal(paidMintCalldata({},p),data);
  for(const action of ['approve','reset','creator-mint','claim','refund'])assert.equal(paidMintCalldata({usdcMint:true},{action,data}),data);
 }
});
test('smart wallet optional attribution uses outer capability only',()=>{
 assert.deepEqual(paidBatchAttribution({usdcMint:true}),{capabilities:{dataSuffix:{value:BUILDER_DATA_SUFFIX,optional:true}}});
 assert.deepEqual(paidBatchAttribution({}),{});
});
