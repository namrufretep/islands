import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {decodeFunctionData,keccak256,stringToHex} from 'viem';
import {flexibleAbi} from './flexible-checkout.js';
const p=new URL('../public/world-minerals-registration/registration.json',import.meta.url);
test('World Minerals II exact unsigned batches bind every approved edition and only new IDs',()=>{
 if(!existsSync(p))return;
 const plan=JSON.parse(readFileSync(p)),a=JSON.parse(readFileSync(new URL('../data/collections/next-000505-000529/review/approval.json',import.meta.url)));
 assert.equal(plan.status,'unsigned_review_only');assert.deepEqual(plan.batches.map(b=>b.islands.length),[16,9]);
 assert.deepEqual(plan.batches.flatMap(b=>b.islands),Array.from({length:25},(_,i)=>505+i));
 assert.equal(plan.approvalSha256,createHash('sha256').update(readFileSync(new URL('../data/collections/next-000505-000529/review/approval.json',import.meta.url))).digest('hex'));
 for(const b of plan.batches){const d=decodeFunctionData({abi:flexibleAbi,data:b.calldata});assert.equal(d.functionName,'registerIslandBatch');assert.equal(d.args[0].length,b.islands.length);assert.equal(createHash('sha256').update(Buffer.from(b.calldata.slice(2),'hex')).digest('hex'),b.calldataSha256);for(const [i,r] of d.args[0].entries()){assert.equal(Number(r.islandId),b.islands[i]);assert.equal(r.northImageSha256,b.editions[i*2].imageSha256);assert.equal(r.southImageSha256,b.editions[i*2+1].imageSha256);}}
 for(const e of plan.batches.flatMap(b=>b.editions)){assert.equal(e.imageSha256,'0x'+a.editions.find(x=>x.id===e.id).sha256);assert.equal(e.metadataHash,keccak256(stringToHex(e.metadataUri)));}
 const page=readFileSync(new URL('../public/world-minerals-registration/review.js',import.meta.url),'utf8');assert.doesNotMatch(page,/eth_sendTransaction|wallet_switchEthereumChain|eth_requestAccounts/);
});
