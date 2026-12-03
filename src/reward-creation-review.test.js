import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyRewardManifest,MANIFEST,CREATION,SOURCE,OWNER} from '../public/reward-creation/verify.js';
import {prepareRewardCreation,requestRewardCreation,NONCE,withDeadline,connectRewardWallet} from '../public/reward-creation/wallet.js';
const candidate={status:'review_only_not_deployed',sourceCommit:SOURCE,chainId:8453,compiler:'0.8.24',optimizerRuns:1,viaIR:true,ownerApproval:false,publicMintApproved:false,rankingVerifier:null,creationTransactionData:null,collection:{creationTemplate:'0x1234',constructorArgumentBytes:32,runtimeBytes:1,initcodeTemplateBytes:2}};
const raw=new TextEncoder().encode(JSON.stringify(candidate));
const sha=async bytes=>bytes===raw?MANIFEST:CREATION;
const fixture=()=>{let record=null;const calls=[];const lock={read:()=>record,write:v=>record=v,clear:()=>record=null};const wallet=async({method,params})=>{calls.push(method);switch(method){case 'eth_accounts':return [OWNER];case 'eth_chainId':return '0x2105';case 'eth_getTransactionCount':return '0x'+NONCE.toString(16);case 'eth_estimateGas':return '0x100';case 'eth_gasPrice':return '0x2';case 'eth_getBalance':return '0xffff';case 'eth_sendTransaction':assert.equal(params[0].nonce,'0x'+NONCE.toString(16));assert.equal(params[0].value,'0x0');assert.equal(params[0].to,undefined);return '0x'+'ab'.repeat(32);default:throw Error(method);}};return {raw,sha,wallet,rpcs:[wallet,wallet],lock,calls};};
test('reward creation requires exact candidate and explicit single closed transaction',async()=>{
 const page=readFileSync(new URL('../public/reward-creation/index.html',import.meta.url),'utf8');
 assert.match(page,/Reject any wallet warning/);assert.match(page,/id="send" disabled/);
 await assert.rejects(verifyRewardManifest(new Uint8Array(),async()=> 'wrong'),/Manifest SHA-256/);
 let calls=0;await assert.rejects(verifyRewardManifest(raw,async()=>++calls===1?MANIFEST:'wrong'),/Creation SHA-256/);
 const f=fixture();assert.equal((await prepareRewardCreation(f)).tx.value,'0x0');assert.ok(!f.calls.includes('eth_sendTransaction'));
 await assert.rejects(requestRewardCreation({...f,confirmed:false}),/confirmation/);
 assert.equal(await requestRewardCreation({...f,confirmed:true}),'0x'+'ab'.repeat(32));
 await assert.rejects(requestRewardCreation({...f,confirmed:true}),/Previous/);
 assert.equal(f.calls.filter(x=>x==='eth_sendTransaction').length,1);
});
test('nonce drift, wrong chain, and unknown wallet results fail closed',async()=>{
 const f=fixture();const drift=async x=>x.method==='eth_getTransactionCount'?'0x0':f.wallet(x);
 await assert.rejects(requestRewardCreation({...f,rpcs:[f.wallet,drift],confirmed:true}),/nonce changed/);assert.ok(!f.calls.includes('eth_sendTransaction'));
 const wrong=async x=>x.method==='eth_chainId'?'0x1':f.wallet(x);
 await assert.rejects(requestRewardCreation({...f,wallet:wrong,confirmed:true}),/Base Mainnet/);
 const broken=async x=>{if(x.method==='eth_sendTransaction')throw Error('disconnected');return f.wallet(x);};
 await assert.rejects(requestRewardCreation({...f,wallet:broken,confirmed:true}),/disconnected/);
 assert.equal(f.lock.read().status,'wallet_request_pending');
 await assert.rejects(requestRewardCreation({...f,confirmed:true}),/Previous/);
});

test('connected creator skips unnecessary account permission prompt; no indefinite read-only wait',async()=>{
 const calls=[];const progress=[];const f=fixture();
 await connectRewardWallet(async x=>{calls.push(x.method);return f.wallet(x)},x=>progress.push(x));
 assert.deepEqual(calls,['eth_accounts']);assert.match(progress[0],/Reading connected/);
 await assert.rejects(withDeadline(()=>new Promise(()=>{}),'test read',10),/timed out/);
});
test('gas checks use both RPCs, not MetaMask estimation, and fail closed on an unavailable RPC',async()=>{
 const f=fixture();const seen=[];
 const wallet=async x=>{if(['eth_estimateGas','eth_gasPrice','eth_getBalance'].includes(x.method))throw Error('Wallet estimation unavailable');return f.wallet(x);};
 const a=async x=>{seen.push('a:'+x.method);return f.wallet(x);};
 const b=async x=>{seen.push('b:'+x.method);if(x.method==='eth_estimateGas')return '0x200';return f.wallet(x);};
 const p=await prepareRewardCreation({...f,wallet,rpcs:[a,b]});
 assert.equal(p.gas,512n);assert.ok(seen.includes('a:eth_estimateGas')&&seen.includes('b:eth_estimateGas'));
 await assert.rejects(requestRewardCreation({...f,wallet,rpcs:[a,async x=>{if(x.method==='eth_estimateGas')throw Error('RPC offline');return b(x);}],confirmed:true}),/RPC offline/);
 assert.ok(!f.calls.includes('eth_sendTransaction'));
});

test('closed creation nonce is bound to the latest reviewed reconciliation',()=>{
 assert.equal(NONCE,18392n);
 const page=readFileSync(new URL('../public/reward-creation/index.html',import.meta.url),'utf8');
 assert.match(page,/nonce 18392/);assert.match(page,/47058638902/);
});
