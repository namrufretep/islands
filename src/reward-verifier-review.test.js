import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {keccak256,toHex,decodeFunctionData,parseAbi,zeroAddress} from 'viem';
import {loadVerifierPolicy,reviewRewardPackage} from '../server/reward-verifier-review.js';
import {CREATOR_ADDRESS} from './launch-config.js';
const a=n=>'0x'+n.toString(16).padStart(40,'0'),h=n=>'0x'+n.toString(16).padStart(64,'0');
const creator=CREATOR_ADDRESS.toLowerCase(),collection=a(20),pool=a(21),verifier=creator,excluded=[a(23)];
const raw={version:1,rankingRule:'paid_artworks_v1',chainId:8453,status:'approved_independently_reviewed',collection,pool,verifier,collectionCodeHash:h(1),poolCodeHash:h(2),deploymentBlock:'10',excluded};
const bytes=Buffer.from(JSON.stringify(raw)),digest=createHash('sha256').update(bytes).digest('hex');
const p=loadVerifierPolicy(bytes,digest);
const evidence={version:3,chainId:8453,collection,pool,verifier,creator,collectionCodeHash:h(1),poolCodeHash:h(2),deploymentBlock:'10',round:'1',close:'100',funds:'1000000',exclusions:[creator,collection,pool,...excluded].sort(),ranked:[a(1),a(2),zeroAddress,zeroAddress,zeroAddress]};
const wrap=e=>({evidence:e,evidenceHash:keccak256(toHex(JSON.stringify(e)))});
test('policy requires an externally pinned digest and requires creator as sole approver',()=>{
 assert.throws(()=>loadVerifierPolicy(bytes,'0'.repeat(64)));
 for(const modified of [{...raw,status:'draft'},{...raw,verifier:a(22)},{...raw,excluded:undefined}]){
  const b=Buffer.from(JSON.stringify(modified));assert.throws(()=>loadVerifierPolicy(b,createHash('sha256').update(b).digest('hex')));
 }
});
test('review compares evidence independently and encodes exact unsigned allocation only',()=>{
 const x=wrap(evidence),result=reviewRewardPackage(p,'1',x,x);
 assert.deepEqual(result.allocation.map(r=>r.amountAtoms),['600000','250000','0','0','0']);assert.equal(result.carryAtoms,'150000');
 assert.equal(result.transaction.to,pool);assert.equal(result.transaction.value,'0');
 const decoded=decodeFunctionData({abi:parseAbi(['function finalize(uint256,address[5],bytes32)']),data:result.transaction.data});
 assert.equal(decoded.functionName,'finalize');assert.equal(decoded.args[0],1n);assert.equal(decoded.args[2],x.evidenceHash);
});
test('mismatched evidence, exclusion changes, wrong contract and ineligible winners block proposal',()=>{
 const x=wrap(evidence);assert.throws(()=>reviewRewardPackage(p,'1',x,wrap({...evidence,funds:'9'})));
 for(const modified of [{...evidence,verifier:a(9)},{...evidence,round:'2'},{...evidence,exclusions:[]},{...evidence,ranked:[creator,a(1),zeroAddress,zeroAddress,zeroAddress]},{...evidence,ranked:[a(1),a(1),zeroAddress,zeroAddress,zeroAddress]},{...evidence,ranked:[zeroAddress,a(1),zeroAddress,zeroAddress,zeroAddress]}]){
  const y=wrap(modified);assert.throws(()=>reviewRewardPackage(p,'1',y,y));
 }
});
