import test from 'node:test';
import assert from 'node:assert/strict';
import {proposedKeyPrice} from './flexible-catalog.js';
import {reviewFlexibleEvidence,assertFlexibleReviewCurrent} from './flexible-reward-approval.js';
import {keccak256,toHex,decodeFunctionData,parseAbi,zeroAddress} from 'viem';
import {CREATOR_ADDRESS,KEY_ADDRESS} from './launch-config.js';
const addr=n=>'0x'+n.toString(16).padStart(40,'0');
const collection=addr(10),pool=addr(11),winner=addr(1),hash='0x'+'ab'.repeat(32);
const config={collection,pool,collectionCodeHash:hash,poolCodeHash:hash,assets:[{address:KEY_ADDRESS,label:'$KEY',decimals:18}]};
const e={version:5,policy:{bps:1500,target:100,shares:[6000,2500,1000,300,200],startPaid:'0'},chainId:8453,collection,pool,creator:CREATOR_ADDRESS,collectionCodeHash:hash,poolCodeHash:hash,round:'1',close:'100',deploymentBlock:'100',paid:'100',issued:'100',exclusions:[CREATOR_ADDRESS,collection,pool].map(a=>a.toLowerCase()).sort(),logs:Array.from({length:100},(_,i)=>({block:'100',index:i,id:String(i+1),from:zeroAddress,to:winner})),paidTokenIds:Array.from({length:100},(_,i)=>String(i+1)),ranked:[winner,zeroAddress,zeroAddress,zeroAddress,zeroAddress],funds:{[KEY_ADDRESS]:'1000'}};
const bundle=e=>({evidence:e,evidenceHash:keccak256(toHex(JSON.stringify(e)))});
test('new planned prices and maximum discount',()=>{
 assert.equal(proposedKeyPrice('blind'),350000n*10n**18n);
 assert.equal(proposedKeyPrice('regional',50),450000n*10n**18n);
 assert.equal(proposedKeyPrice('direct',50),750000n*10n**18n);
});
test('administrator review reconstructs winner ranking and exact carry',()=>{
 const r=reviewFlexibleEvidence(bundle(e),config);
 assert.equal(r.assets[0].allocation[0].amount,600n);assert.equal(r.assets[0].carry,400n);
 const d=decodeFunctionData({abi:parseAbi(['function finalize(uint256,address[],bytes32)']),data:r.data});
 assert.equal(d.args[0],1n);assert.equal(d.args[2],r.evidenceHash);
 assert.throws(()=>reviewFlexibleEvidence(bundle({...e,ranked:[addr(2),...e.ranked.slice(1)]}),config),/Ranking/);
});
test('changed round funds fail closed',async()=>{
 const r=reviewFlexibleEvidence(bundle(e),config);
 const c=funds=>({getBlockNumber:async()=>500n,readContract:async({functionName})=>functionName==='rounds'?[100n,false,hash]:functionName==='roundPolicy'?[1500,100,[6000,2500,1000,300,200],0n]:funds});
 await assertFlexibleReviewCurrent(c(1000n),config,r);
 await assert.rejects(assertFlexibleReviewCurrent(c(1001n),config,r),/changed/);
});
