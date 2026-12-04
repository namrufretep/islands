import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeFunctionData,zeroAddress} from 'viem';
import {recoveryActions,recoveryPlan,recoveryAbi} from './flexible-recovery.js';
const account='0x'+'56'.repeat(20),token='0x'+'78'.repeat(20),other='0x'+'34'.repeat(20);
const base={id:5n,head:5n,account,draw:{id:5n,payer:account,ready:false,expiresAt:100n},claim:null,now:101n,status:1};
test('only original payer and eligible FIFO head may recover or expire',()=>{
 assert.equal(recoveryActions(base).expire,true);
 assert.equal(recoveryActions({...base,status:3}).expire,false);
 assert.equal(recoveryActions({...base,status:null}).expire,false);
 assert.equal(recoveryActions({...base,head:4n}).expire,false);
 assert.equal(recoveryActions({...base,account:other}).recover,false);
 assert.equal(recoveryActions({...base,draw:{...base.draw,ready:true}}).allocate,true);
 assert.equal(recoveryActions({...base,draw:{...base.draw,ready:true}}).expire,false);
});
test('refund is specific to original payment token, not request ID or current price',()=>{
 const s={id:5n,actions:{},refunds:[{address:token,amount:50n},{address:other,amount:0n}]};
 const p=recoveryPlan(s,'refund',token);
 assert.equal(p.id,undefined);assert.equal(p.amount,50n);
 assert.equal(decodeFunctionData({abi:recoveryAbi,data:p.data}).args[0].toLowerCase(),token);
 assert.throws(()=>recoveryPlan(s,'refund',other),/unavailable/);
});
test('claim binds request ID and original recipient; recovery uses original proof only',()=>{
 const s={id:5n,actions:{ownClaim:true,recover:true},refunds:[]};
 const claim=decodeFunctionData({abi:recoveryAbi,data:recoveryPlan(s,'claim').data});
 assert.deepEqual(claim.args,[5n,zeroAddress]);
 assert.throws(()=>recoveryPlan(s,'recover',undefined,['0x00']),/unavailable/);
 const proof='0x'+'ab'.repeat(32);
 assert.deepEqual(decodeFunctionData({abi:recoveryAbi,data:recoveryPlan(s,'recover',undefined,[proof,proof]).data}).args,[5n,proof,proof]);
});

test('queue advancement calldata binds reviewed request ID',()=>{
 const s={id:5n,actions:{allocate:true,expire:true},refunds:[]};
 for(const a of ['allocate','expire'])assert.deepEqual(decodeFunctionData({abi:recoveryAbi,data:recoveryPlan(s,a).data}).args,[5n]);
});
