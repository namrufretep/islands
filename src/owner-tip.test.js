import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTipAmount,buildTipTransaction,sendOwnerTip,KEY_TOKEN} from './owner-tip.js';
const from='0x'+'1'.repeat(40),recipient='0x'+'2'.repeat(40);
test('precise amounts and rejected malformed inputs',()=>{
 assert.equal(parseTipAmount('0.001',18),1000000000000000n);
 for(const input of ['0','-1','1e3','1.0001','', 'NaN'])assert.throws(()=>parseTipAmount(input,3));
});
test('ETH uses direct native transfer and KEY uses exact ERC20 transfer',()=>{
 assert.deepEqual(buildTipTransaction({asset:'ETH',amount:'0.001',from,recipient}),{from,to:recipient,value:'0x38d7ea4c68000'});
 const tx=buildTipTransaction({asset:'KEY',amount:'1.5',decimals:6,from,recipient});
 assert.equal(tx.to,KEY_TOKEN);assert.equal(tx.value,'0x0');
 assert.equal(tx.data,'0xa9059cbb'+recipient.slice(2).padStart(64,'0')+(1500000n).toString(16).padStart(64,'0'));
});
test('wrong network rejects without sending',async()=>{
 const calls=[];const p={request:async ({method})=>{calls.push(method);return '0x1';}};
 await assert.rejects(sendOwnerTip(p,{asset:'ETH',amount:'1',recipient}),/Switch/);
 assert.deepEqual(calls,['eth_chainId']);
});
test('KEY reads decimals and submits only the expected transaction',async()=>{
 let tx;const hash='0x'+'a'.repeat(64);
 const p={request:async ({method,params})=>{
  if(method==='eth_chainId')return '0x2105';
  if(method==='eth_accounts')return [from];
  if(method==='eth_call')return '0x'+(6).toString(16).padStart(64,'0');
  if(method==='eth_sendTransaction'){tx=params[0];return hash;}
  throw Error(method);
 }};
 assert.equal(await sendOwnerTip(p,{asset:'KEY',amount:'2.5',recipient}),hash);
 assert.deepEqual(tx,buildTipTransaction({asset:'KEY',amount:'2.5',decimals:6,from,recipient}));
});
