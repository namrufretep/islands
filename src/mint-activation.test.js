import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {NATIVE_OWNER_TRANSACTION,activationVisible,activationReadable,activationAllowed,activationPlan,activationAbi,verifyActivationReceipt,adminQueuePlan} from './mint-activation.js';import {OWNER_RELEASE_PIN as pin} from './flexible-owner-release.js';import {CREATOR_ADDRESS} from './launch-config.js';import {decodeFunctionData,encodeEventTopics,encodeAbiParameters} from 'viem';
import {usdcOwnerConfig} from './usdc-payment.js';
import {recoveryAbi} from './flexible-recovery.js';
const c={...pin,assets:[pin.asset],authorization:'owner-operated-all-modes',ownerAllModes:true,checkoutTransactions:true},w={address:CREATOR_ADDRESS,source:'browser',provider:{}},s={paid:false,random:false,available:100n,paymentEnabled:true,prices:[350n,600n,1000n],randomReady:true};
test('mint activation requires signed admin and pinned owner wallet from an allowed provider',()=>{assert.equal(activationAllowed(c,w,true),true);assert.equal(activationAllowed(c,w,false),false);assert.equal(activationAllowed(c,{...w,source:'farcaster'},true),true);assert.equal(activationAllowed(c,{...w,source:'farcaster'},false),false);assert.equal(activationAllowed(c,{...w,source:'unknown'},true),false);assert.equal(activationAllowed(c,{...w,address:'0x'+'ab'.repeat(20)},true),false);});
test('USDC migration preserves the owner mint controls',()=>{const u=usdcOwnerConfig(c);assert.equal(activationAllowed(u,w,true),true);assert.deepEqual(activationPlan(u,w,true,s,'paid',true),activationPlan(c,w,true,s,'paid',true));assert.equal(activationAllowed(u,{...w,address:pin.signer},true),false);});
test('paid and random switches are exact owner functions; random opens only after paid and oracle readiness',()=>{const p=activationPlan(c,w,true,s,'paid',true);assert.deepEqual(decodeFunctionData({abi:activationAbi,data:p.data}),{functionName:'setKeyMintEnabled',args:[true]});assert.throws(()=>activationPlan(c,w,true,s,'random',true));assert.throws(()=>activationPlan(c,w,true,{...s,paid:true,randomReady:false},'random',true));assert.throws(()=>activationPlan(c,w,true,{...s,available:0n},'paid',true));assert.equal(activationPlan(c,w,true,{...s,paid:true},'random',true).event,'RandomMintEnabled');assert.equal(activationPlan(c,w,true,{...s,paid:true,available:0n},'paid',false).enabled,false);});
test('activation receipt must have exact event, owner, contract and boolean',()=>{const p=activationPlan(c,w,true,s,'paid',true);const r={status:'success',from:w.address,to:c.collection,logs:[{address:c.collection,topics:encodeEventTopics({abi:activationAbi,eventName:p.event}),data:encodeAbiParameters([{type:'bool'}],[true])}]};assert.doesNotThrow(()=>verifyActivationReceipt(r,p,w.address));assert.throws(()=>verifyActivationReceipt(r,{...p,enabled:false},w.address));});

test('owner can locate mint controls before administrator verification, but cannot transact',()=>{assert.equal(activationVisible(c,w),true);assert.equal(activationVisible(c,{...w,source:'farcaster'}),true);assert.equal(activationVisible(c,{...w,address:'0x'+'ab'.repeat(20)}),false);assert.equal(activationAllowed(c,w,false),false);assert.equal(activationAllowed(c,{...w,source:'farcaster'},true),true);assert.equal(activationAllowed(c,{...w,source:'farcaster'},false),false);assert.equal(activationAllowed(c,{...w,source:'unknown'},true),false);});

test('native Farcaster plans all four owner-only switches with the identical calldata',()=>{
 const f={...w,source:'farcaster'};
 for(const kind of ['paid','random'])for(const enabled of [true,false]){
  const snapshot={...s,paid:kind==='paid'?!enabled:true,random:kind==='random'?!enabled:false};
  assert.deepEqual(activationPlan(c,f,true,snapshot,kind,enabled),activationPlan(c,w,true,snapshot,kind,enabled));
  assert.throws(()=>activationPlan(c,f,false,snapshot,kind,enabled));
  assert.throws(()=>activationPlan(c,{...f,address:'0x'+'ab'.repeat(20)},true,snapshot,kind,enabled));
 }
});

test('native owner can read status without signature but cannot plan switch changes',()=>{const f={...w,source:'farcaster'};assert.equal(activationReadable(c,f),true);assert.equal(activationAllowed(c,f,false),false);assert.throws(()=>activationPlan(c,f,false,s,'paid',true));assert.equal(activationReadable(c,{...f,address:'0x'+'ab'.repeat(20)}),false);});

test('direct review is explicit and native-only; it does not change owner, deployment or switch calldata',()=>{
 const f={...w,source:'farcaster'},mode=NATIVE_OWNER_TRANSACTION;
 assert.equal(activationAllowed(c,f,mode),true);
 for(const wallet of [w,{...f,source:'unknown'},{...f,address:'0x'+'ab'.repeat(20)},{...f,provider:null}])assert.equal(activationAllowed(c,wallet,mode),false);
 assert.equal(activationAllowed({...c,checkoutTransactions:false},f,mode),false);
 assert.equal(activationAllowed({...c,collection:'0x'+'ab'.repeat(20)},f,mode),false);
 for(const kind of ['paid','random'])for(const enabled of [true,false]){
  const snapshot={...s,paid:kind==='paid'?!enabled:true,random:kind==='random'?!enabled:false};
  assert.deepEqual(activationPlan(c,f,mode,snapshot,kind,enabled),activationPlan(c,w,true,snapshot,kind,enabled));
 }
 assert.throws(()=>activationPlan(c,f,mode,s,'random',true));
 assert.match(readFileSync(new URL('../contracts/IslandsFlexibleCore.sol',import.meta.url),'utf8'),/function setKeyMintEnabled\(bool enabled\) external onlyOwner/);
 assert.match(readFileSync(new URL('../contracts/IslandsFlexibleLaunchBase.sol',import.meta.url),'utf8'),/function setRandomMintEnabled\(bool enabled\) external onlyOwner/);
});

test('administrator queue recovery advances a ready blocked FIFO head only, including USDC',()=>{
 const conf=usdcOwnerConfig({...c,recoveryTransactions:true});
 const draw={id:14n,ready:true,paymentToken:conf.mintAsset.address};
 const q={head:14n,pending:1n,admission:100n,now:101n,blocked:true,draw};
 const p=adminQueuePlan(conf,w,true,q);
 assert.equal(p.to,conf.collection);assert.equal(p.id,14n);assert.equal(p.event,'RandomMintAllocated');
 assert.deepEqual(decodeFunctionData({abi:recoveryAbi,data:p.data}),{functionName:'allocateRandomMint',args:[14n]});
 for(const bad of [{...q,blocked:false},{...q,draw:{...draw,ready:false}},{...q,head:15n},{...q,draw:{...draw,paymentToken:'0x'+'ef'.repeat(20)}}])assert.throws(()=>adminQueuePlan(conf,w,true,bad));
 assert.throws(()=>adminQueuePlan(conf,w,false,q));
 assert.throws(()=>adminQueuePlan(conf,{...w,address:'0x'+'ab'.repeat(20)},true,q));
 assert.throws(()=>adminQueuePlan({...conf,recoveryTransactions:false,transactions:false},w,true,q));
});
