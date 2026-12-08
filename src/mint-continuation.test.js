import test from 'node:test';
import assert from 'node:assert/strict';
import {assertMintContinuation} from './mint-continuation.js';
const wallet={address:'0x'+'11'.repeat(20)},asset={address:'0x'+'22'.repeat(20)},collection='0x'+'33'.repeat(20),selection={mode:'direct',tokenId:1n};
const reviewed={wallet,paymentToken:asset.address,selection,p:{action:'approve',price:100n},fee:0n,metadataHash:'hash'};
const next={action:'mint',price:100n,value:0n,to:collection};
const snapshot={account:wallet.address,asset,collection,selection,allowance:100n,fee:0n,metadataHash:'hash'};
test('sequential continuation requires exactly the same reviewed purchase and allowance',()=>{
 assert.equal(assertMintContinuation(reviewed,next,snapshot),true);
 for(const p of [{...next,action:'approve'},{...next,price:101n},{...next,value:1n},{...next,to:asset.address}])assert.throws(()=>assertMintContinuation(reviewed,p,snapshot));
 for(const s of [{...snapshot,allowance:99n},{...snapshot,fee:1n},{...snapshot,metadataHash:'other'},{...snapshot,account:asset.address},{...snapshot,asset:{address:collection}},{...snapshot,selection:{...selection,tokenId:2n}}])assert.throws(()=>assertMintContinuation(reviewed,next,s));
 assert.throws(()=>assertMintContinuation({...reviewed,p:{action:'reset',price:100n}},next,snapshot));
});
test('random mint preserves selected region and reviewed randomness fee',()=>{
 const selection={mode:'regional',region:'Europe'},r={...reviewed,selection,metadataHash:undefined,fee:5n},s={...snapshot,selection,metadataHash:undefined,fee:5n},p={...next,value:5n};
 assert.equal(assertMintContinuation(r,p,s),true);
 assert.throws(()=>assertMintContinuation(r,p,{...s,selection:{...selection,region:'Asia'}}));
});
