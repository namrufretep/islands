import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {releaseApproved,verifyCandidate,prepareCreation,requestCreation} from './closed-deployment.js';
const page=readFileSync(new URL('../public/deploy-review/deploy.html',import.meta.url),'utf8');
const read=id=>JSON.parse(page.match(new RegExp('<script type="application/json" id="'+id+'">([\\s\\S]*?)</script>'))[1]);
const a=read('candidateData'),g=read('releaseData'),sha=async x=>createHash('sha256').update(x).digest('hex');
const approved={...g,reviewReference:'test-only'};
const blocked={...g,ownerApproval:'pending',closedDeploymentRiskAccepted:false};
const owner=a.from.toLowerCase();
test('actual page authorizes closed creation only; candidate pinned; no calls before owner release',async()=>{assert.equal(releaseApproved(g),true);assert.equal(g.independentReview,'pending');assert.equal(g.publicMintApproved,false);assert.equal(releaseApproved(blocked),false);assert.match(page,/id="deploy" disabled/);assert.equal((await verifyCandidate(a,sha)).data,a.data);await assert.rejects(prepareCreation(()=>assert.fail('RPC called'),a,blocked,sha),/blocked/);await assert.rejects(requestCreation(()=>assert.fail('RPC called'),{},blocked,true,{}),/release/);});
test('candidate tampering rejected',async()=>{await assert.rejects(verifyCandidate({...a,data:a.data.slice(0,-2)+'ff'},sha),/hash mismatch/);});
test('approved mock flow creates exactly one creation request, never sends value',async()=>{const calls=[];let record=null;const lock={read:()=>record,write:v=>record=v,clear:()=>record=null};const request=async x=>{calls.push(x.method);if(x.method==='eth_accounts')return [owner];if(x.method==='eth_chainId')return '0x2105';if(x.method==='eth_estimateGas')return '0x100';if(x.method==='eth_gasPrice')return '0x2';if(x.method==='eth_getBalance')return '0xffff';assert.equal(x.method,'eth_sendTransaction');assert.deepEqual(x.params,[{from:owner,data:a.data,value:'0x0'}]);return '0x'+'ab'.repeat(32);};const p=await prepareCreation(request,a,approved,sha);assert.ok(!calls.includes('eth_sendTransaction'));await assert.rejects(requestCreation(request,p,approved,false,lock),/confirmation/);assert.equal(await requestCreation(request,p,approved,true,lock),'0x'+'ab'.repeat(32));await assert.rejects(requestCreation(request,p,approved,true,lock),/Previous/);assert.equal(calls.filter(x=>x==='eth_sendTransaction').length,1);});
test('uncertain wallet error preserves deployment lock',async()=>{let record;const lock={read:()=>record,write:v=>record=v,clear:()=>record=null};const rpc=async x=>{if(x.method==='eth_accounts')return [owner];if(x.method==='eth_chainId')return '0x2105';throw Error('transport disconnected');};await assert.rejects(requestCreation(rpc,{tx:{}},approved,true,lock),/disconnected/);assert.equal(record.status,'wallet_request_pending');});

test('closed risk exception is explicit and never authorizes paid mint',()=>{for(const bad of [{closedDeploymentRiskAccepted:false},{reviewMode:'independent'},{publicMintApproved:true},{ownerApproval:'pending'},{sourceCommit:'wrong'},{creationCodeSha256:'wrong'},{independentReview:'failed'},{reviewReference:''}])assert.equal(releaseApproved({...g,...bad}),false);});
