import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyRewardManifest,MANIFEST,CREATION,SOURCE} from '../public/reward-creation/verify.js';
test('new reward review page has no wallet or transaction path; refuses unpinned files',async()=>{
 const page=readFileSync(new URL('../public/reward-creation/index.html',import.meta.url),'utf8');const js=readFileSync(new URL('../public/reward-creation/review.js',import.meta.url),'utf8');
 assert.match(page,/Submission is not yet enabled/);assert.doesNotMatch(page+js,/eth_sendTransaction|eth_requestAccounts|personal_sign/);
 await assert.rejects(verifyRewardManifest(new Uint8Array(),async()=> 'wrong'),/Manifest SHA-256/);
 const candidate={status:'review_only_not_deployed',sourceCommit:SOURCE,chainId:8453,compiler:'0.8.24',optimizerRuns:1,viaIR:true,ownerApproval:false,publicMintApproved:false,rankingVerifier:null,creationTransactionData:null,collection:{creationTemplate:'0x1234',constructorArgumentBytes:32,runtimeBytes:1,initcodeTemplateBytes:2}};
 const raw=new TextEncoder().encode(JSON.stringify(candidate));
 let calls=0;await assert.rejects(verifyRewardManifest(raw,async()=>++calls===1?MANIFEST:'wrong'),/Creation SHA-256/);
 calls=0;const out=await verifyRewardManifest(raw,async()=>++calls===1?MANIFEST:CREATION);assert.equal(out.dataBytes,34);assert.match(out.data,/fc5708cb64604dcf6f62de5d63a051ed577e10c1$/);
});
