import test from 'node:test';
import assert from 'node:assert/strict';
import {keccak256,sha256,toHex,zeroAddress} from 'viem';
import {validateApprovalBundle} from './reward-approval.js';
import {CREATOR_ADDRESS} from './launch-config.js';
const addr=n=>'0x'+n.toString(16).padStart(40,'0'),h=n=>'0x'+n.toString(16).padStart(64,'0');
const collection=addr(1000),pool=addr(1001),creator=CREATOR_ADDRESS.toLowerCase(),a=addr(1),b=addr(2);
const config={collection,pool,codeHash:h(1),poolCodeHash:h(2)};
const policyText=JSON.stringify({version:1,rankingRule:'paid_artworks_v1',chainId:8453,status:'approved_independently_reviewed',collection,pool,verifier:creator,collectionCodeHash:config.codeHash,poolCodeHash:config.poolCodeHash,deploymentBlock:'10',excluded:[]});
const policy=sha256(toHex(policyText)).slice(2);
const logs=Array.from({length:101},(_,i)=>({block:'100',index:i,id:String(i+1),from:zeroAddress,to:i<60?a:i<100?b:creator}));
const evidence={version:3,chainId:8453,collection,pool,collectionCodeHash:config.codeHash,poolCodeHash:config.poolCodeHash,creator,verifier:creator,deploymentBlock:'10',round:'1',close:'100',blockHash:h(3),funds:'1000000',paid:'100',issued:'101',logs,paidTokenIds:logs.slice(0,100).map(l=>l.id),exclusions:[creator,collection,pool].sort(),ranked:[a,b,zeroAddress,zeroAddress,zeroAddress]};
function wrap(e=evidence){
 const evidenceHash=keccak256(toHex(JSON.stringify(e)));
 return {evidence:e,evidenceHash,policyText,review:{status:'unsigned_review_only',chainId:8453,policySha256:policy,evidenceHash,verifier:creator,round:e.round,snapshotBlock:e.close,allocation:e.ranked.map((winner,i)=>({rank:i+1,winner,amountAtoms:['600000','250000','0','0','0'][i]})),carryAtoms:'150000'}};
}
test('creator preview reconstructs paid holdings and exact payout, not arbitrary supplied ranking',()=>{
 const s=validateApprovalBundle(wrap(),config,policy);assert.deepEqual(s.winners,evidence.ranked);assert.equal(s.carry,150000n);
 for(const e of [{...evidence,ranked:[b,a,zeroAddress,zeroAddress,zeroAddress]},{...evidence,ranked:[creator,b,zeroAddress,zeroAddress,zeroAddress]},{...evidence,logs:logs.slice(0,100)},{...evidence,paidTokenIds:evidence.paidTokenIds.slice(1)},{...evidence,exclusions:[collection,pool]},{...evidence,pool:addr(99)}])assert.throws(()=>validateApprovalBundle(wrap(e),config,policy));
});
test('wrong policy hash, tampered evidence and incorrect amount reject approval',()=>{
 const x=wrap();assert.throws(()=>validateApprovalBundle(x,config,'b'.repeat(64)));
 assert.throws(()=>validateApprovalBundle({...x,evidence:{...evidence,funds:'2000000'}},config,policy));
 assert.throws(()=>validateApprovalBundle({...x,review:{...x.review,carryAtoms:'0'}},config,policy));
});

test('policy bytes and additional exclusions must be independently pinned',()=>{const x=wrap();assert.throws(()=>validateApprovalBundle({...x,policyText:policyText+' '},config,policy));assert.throws(()=>validateApprovalBundle(wrap({...evidence,exclusions:[...evidence.exclusions,addr(99)].sort()}),config,policy));});

test('creator approval rejects transfer events outside the reviewed snapshot window',()=>{
 for(const block of ['9','101']){const changed=logs.map((l,i)=>i===0?{...l,block}:l);assert.throws(()=>validateApprovalBundle(wrap({...evidence,logs:changed}),config,policy));}
});
