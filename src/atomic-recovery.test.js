import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeFunctionData,encodeEventTopics,encodeAbiParameters,parseAbi,zeroAddress} from 'viem';
import {batchRecoveryPlan,supportsAtomicRecovery,verifyBatchEvents} from './atomic-recovery.js';
import {recoveryAbi} from './flexible-recovery.js';
const account='0x'+'11'.repeat(20),collection='0x'+'22'.repeat(20),asset='0x'+'33'.repeat(20),other='0x'+'44'.repeat(20);
const s={id:7n,head:7n,actions:{own:true,allocate:true},draw:{id:7n,ready:true,payer:account,recipient:account,paymentToken:asset,price:600000n}};
test('batch contains only zero-value allocation and original recipient claim',()=>{
 const p=batchRecoveryPlan(s,collection,account);
 assert.equal(p.calls.length,2);
 assert.ok(p.calls.every(c=>c.to===collection&&c.value==='0x0'));
 assert.deepEqual(decodeFunctionData({abi:recoveryAbi,data:p.calls[0].data}).args,[7n]);
 assert.deepEqual(decodeFunctionData({abi:recoveryAbi,data:p.calls[1].data}).args,[7n,zeroAddress]);
 assert.throws(()=>batchRecoveryPlan({...s,head:6n},collection,account));
 assert.throws(()=>batchRecoveryPlan({...s,draw:{...s.draw,recipient:other}},collection,account));
 assert.throws(()=>batchRecoveryPlan({...s,actions:{own:true,allocate:false}},collection,account));
});
test('only already supported atomic wallets qualify, never upgrade-ready or unsupported',async()=>{
 for(const [status,want] of [['supported',true],['ready',false],['unsupported',false]]){
  assert.equal(await supportsAtomicRecovery({address:account,provider:{request:async()=>({'0x2105':{atomic:{status}}})}}),want);
 }
 assert.equal(await supportsAtomicRecovery({address:account,provider:{request:async()=>{throw Error('unsupported')}}}),false);
});
const abi=parseAbi(['event RandomMintAllocated(uint256 indexed drawId,uint256 indexed tokenId)','event RandomMintClaimed(uint256 indexed drawId,uint256 indexed tokenId)','event PaidMint(uint256 indexed tokenId,address indexed payer,address indexed recipient,address paymentToken,uint256 price,address payout)','event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)']);
const ev=(eventName,args,data='0x')=>({address:collection,topics:encodeEventTopics({abi,eventName,args}),data});
const allocated=ev('RandomMintAllocated',{drawId:7n,tokenId:9n}),claimed=ev('RandomMintClaimed',{drawId:7n,tokenId:9n}),paid=ev('PaidMint',{tokenId:9n,payer:account,recipient:account},encodeAbiParameters([{type:'address'},{type:'uint256'},{type:'address'}],[asset,600000n,other])),transfer=ev('Transfer',{from:zeroAddress,to:account,tokenId:9n});
test('batch success requires exact on-chain allocation, claim, paid mint and recipient transfer',()=>{
 const p=batchRecoveryPlan(s,collection,account);
 assert.equal(verifyBatchEvents([allocated,paid,transfer,claimed],p,collection),9n);
 for(const logs of [[allocated,claimed],[allocated,paid,claimed],[claimed,paid,transfer,allocated],[allocated,paid,transfer,ev('RandomMintClaimed',{drawId:8n,tokenId:9n})]])assert.throws(()=>verifyBatchEvents(logs,p,collection));
 assert.throws(()=>verifyBatchEvents([allocated,paid,transfer,claimed],{...p,price:'1'},collection));
});
