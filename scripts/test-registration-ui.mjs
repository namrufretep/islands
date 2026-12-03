import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
const js=readFileSync('public/flexible-register/review.js','utf8'),html=readFileSync('public/flexible-register/index.html','utf8');
const packageBytes=readFileSync('unsigned-package/registration-batches.json'),bundle=JSON.parse(packageBytes);
const contract='0xa974c0e96393c6daf054fe0d7a9f16112eac0c8f',owner='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1';
const pool='0x0f9cc51fe4d2196be5be4268a2f9bef55c3cc3ab',key='0xb0ca1e094a1779018b194ac6151ece8d6f05db07';
const txHash='0x658f5b77c7b5281b2b84c3c97b5d0232f7e8380659fbc6646ced915e35198e8a',blockHash='0x7f4f5a2e299d7913ce43a0120bb9afa45ce0997c6feb5b51a2284249daac0b94',block='0x'+(65648544).toString(16);
const creation=readFileSync('unsigned-package/unsigned-creation.hex','utf8').trim();
const selectors=['owner()','KEY()','rewardPool()','collection()','creator()','keyMintEnabled()','randomMintEnabled()','pendingDraws()','issuedCount()','availableInPool(bytes32)','registerIslandBatch((uint256,bytes32,bytes32,bytes32)[])','editions(uint256)','editionRegion(uint256)','randomEligible(uint256)'];
const castSig=s=>execFileSync('cast',['sig',s],{encoding:'utf8'}).trim().slice(2);
test('all registration selectors independently match cast',()=>{for(const s of selectors)assert.ok(js.includes(castSig(s)),s);});
function setup({live=false,ambiguous=false,reject=false,nonce='0x47db',pendingNonce=nonce,nonempty=false}={}){
 const nodes=new Map();
 for(const m of html.matchAll(/<([\w-]+)[^>]*\bid="([^"]+)"[^>]*>/g))nodes.set(m[2],{disabled:/\bdisabled\b/.test(m[0]),checked:false,textContent:'',value:'',replaceChildren(...args){this.value=args[0]?.value??'';}});
 const n=id=>nodes.get(id),calls=[],storage=new Map(),hash='0x'+'ab'.repeat(32);
 const wallet={request:async x=>{calls.push(x);if(x.method==='eth_accounts')return [owner];if(x.method==='eth_chainId')return '0x2105';if(x.method==='eth_sendTransaction'){if(reject)throw Object.assign(Error('rejected'),{code:4001});if(ambiguous)throw Error('disconnected');return hash;}throw Error('unexpected wallet method');}};
 const ctx={document:{getElementById:n,createElement:()=>({})},window:{location:{origin:'https://islands-kappa.vercel.app'},ethereum:wallet},navigator:{locks:{request:async(k,o,fn)=>fn({})}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},TextDecoder,AbortSignal,URL,setTimeout,clearTimeout,Date:live?Date:class extends Date{static now(){return (this.tick=(this.tick||0)+1000);}},crypto:live?webcrypto:{subtle:{digest:async(algo,b)=>{if(b.length===1)return Uint8Array.from('de6dd487ee7bfe84578e8b3a387f67becde622b32dfefaead169db593053fd82'.match(/../g),v=>parseInt(v,16)).buffer;return webcrypto.subtle.digest(algo,b);}}},fetch:async(u,o)=>{
 if(live)return fetch(u,{...o,headers:{...o.headers,Accept:'application/json','User-Agent':'ISLANDS-ReadOnly-Review/1.0'}});
 const {method,params}=JSON.parse(o.body);let result;
 const word=v=>'0x'+v.replace(/^0x/,'').padStart(64,'0');
 switch(method){
 case 'eth_chainId':result='0x2105';break;
 case 'eth_getBlockByNumber':result={number:block,hash:blockHash};break;
 case 'eth_getTransactionByHash':result={hash:txHash,from:owner,to:null,nonce:'0x47da',value:'0x0',input:creation};break;
 case 'eth_getTransactionReceipt':result={transactionHash:txHash,status:'0x1',contractAddress:contract,blockNumber:block,blockHash};break;
 case 'eth_getCode':result='0x01';break;
 case 'eth_getBalance':result='0xffffffffff';break;
 case 'eth_getTransactionCount':result=params[1]==='pending'?pendingNonce:nonce;break;
 case 'eth_estimateGas':result='0x100';break;
 case 'eth_gasPrice':result='0x2';break;
 case 'eth_call':{const d=params[0].data,s=d.slice(2,10);if(s==='82ad56cb'){const raw=d.slice(10),w=n=>BigInt(n).toString(16).padStart(64,'0'),n=Number(BigInt('0x'+raw.slice(64,128)));assert.equal(params[0].to.toLowerCase(),'0xca11bde05977b3631167028862be2a173976ca11');const tuples=[];for(let i=0;i<n;i++){const start=128+2*Number(BigInt('0x'+raw.slice(128+i*64,192+i*64)));assert.equal(raw.slice(start,start+64),contract.slice(2).padStart(64,'0'));assert.equal(BigInt('0x'+raw.slice(start+64,start+128)),0n);assert.equal(BigInt('0x'+raw.slice(start+128,start+192)),96n);const sig=raw.slice(start+256,start+264);assert.ok(['279c806e','db8d6a89','3449a852'].includes(sig));const bytes=sig==='279c806e'?64:32;tuples.push(w(1)+w(64)+w(bytes)+(nonempty&&sig==='279c806e'?'1':'0')+'0'.repeat(bytes*2-1));}let offset=32*n;result='0x'+w(32)+w(n)+tuples.map(t=>{const a=w(offset);offset+=t.length/2;return a;}).join('')+tuples.join('');break;}const m={'8da5cb5b':owner,'2dc387b3':key,'66666aa9':pool,'7de1e536':contract,'02d05d3f':owner};result=m[s]?word(m[s]):s==='2077c7c7'?'0x':s==='279c806e'?'0x'+'0'.repeat(128):word('0');break;}
 default:throw Error('unexpected RPC '+method);
 }
 return {ok:true,json:async()=>({result})};
 }};
 vm.runInNewContext(js,ctx);
 async function review(){n('file').files=[{size:packageBytes.length,arrayBuffer:async()=>packageBytes}];await n('file').onchange();assert.match(n('packageStatus').textContent,/Exact package verified/);await n('check').onclick();assert.match(n('status').textContent,/Finalized deployment verified/);await n('simulate').onclick();assert.match(n('batchStatus').textContent,/both simulations passed/);}
 return {n,calls,storage,review};
}
test('real package and mocked first-batch wallet flow',async()=>{const x=setup();await x.review();assert.equal(x.n('register').disabled,true);x.n('consent').checked=true;x.n('consent').onchange();assert.equal(x.n('register').disabled,false);await x.n('register').onclick();const sends=x.calls.filter(c=>c.method==='eth_sendTransaction');assert.equal(sends.length,1);assert.equal(sends[0].params[0].to,contract);assert.equal(sends[0].params[0].data,bundle.batches[0].calldata);assert.equal(sends[0].params[0].value,'0x0');assert.equal(x.storage.size,1);await x.n('register').onclick();assert.equal(x.calls.filter(c=>c.method==='eth_sendTransaction').length,1);});
test('rejection clears lock; ambiguous submission preserves it',async()=>{for(const opts of [{reject:true},{ambiguous:true}]){const x=setup(opts);await x.review();x.n('consent').checked=true;x.n('consent').onchange();await x.n('register').onclick();assert.equal(x.storage.size,opts.ambiguous?1:0);}});
test('read-only real Base batch simulation in actual registration page', {skip:process.env.ISLANDS_LIVE_CHECK!=='1',timeout:180000},async()=>{const x=setup({live:true});await x.review();assert.equal(x.calls.length,0);console.log(x.n('batchStatus').textContent);});

test('failed request recovery never sends and requires new review, same nonce',async()=>{const x=setup({ambiguous:true});await x.review();x.n('consent').checked=true;x.n('consent').onchange();await x.n('register').onclick();assert.equal(x.storage.size,1);const before=x.calls.filter(c=>c.method==='eth_sendTransaction').length;assert.equal(x.n('recover').disabled,true);x.n('recoverConsent').checked=true;x.n('recoverConsent').onchange();await x.n('recover').onclick();assert.match(x.n('recoverStatus').textContent,/Recovery complete/);assert.equal(x.calls.filter(c=>c.method==='eth_sendTransaction').length,before);assert.equal(x.n('register').disabled,true);assert.equal(x.storage.size,1);assert.match([...x.storage.keys()][0],/:recovered$/);await x.n('simulate').onclick();x.n('consent').checked=true;x.n('consent').onchange();await x.n('register').onclick();assert.equal(x.calls.filter(c=>c.method==='eth_sendTransaction').length,before+1);assert.equal(x.calls.filter(c=>c.method==='eth_sendTransaction').at(-1).params[0].nonce,'0x47db');});
test('recovery refuses known hash, wrong nonce, pending nonce, changed payload or occupied edition',async()=>{for(const scenario of ['hash','nonce','pending','payload','occupied']){const x=setup({nonce:scenario==='nonce'?'0x47dc':'0x47db',pendingNonce:scenario==='pending'?'0x47dc':scenario==='nonce'?'0x47dc':'0x47db',nonempty:scenario==='occupied'});x.n('file').files=[{size:packageBytes.length,arrayBuffer:async()=>packageBytes}];await x.n('file').onchange();const k='islands:registration:8453:'+contract;const old=JSON.stringify({number:1,nonce:'0x47db',data:scenario==='payload'?'0x1234':bundle.batches[0].calldata,state:'awaiting-wallet',...(scenario==='hash'?{hash:'0x'+'ab'.repeat(32)}:{})});x.storage.set(k,old);x.n('recoverConsent').checked=true;x.n('recoverConsent').onchange();await x.n('recover').onclick();assert.equal(x.storage.get(k),old,scenario);assert.equal(x.calls.filter(c=>c.method==='eth_sendTransaction').length,0);}});
