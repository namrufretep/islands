import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
const js=readFileSync('public/flexible-pyth/review.js','utf8'),html=readFileSync('public/flexible-pyth/index.html','utf8');
test('selectors and exact simulated payload',()=>{
 for(const s of ['entropy()','entropyProvider()','entropyCallbackGas()','getDefaultProvider()','getFeeV2(address,uint32)','configureRandomness(address,address,uint32)'])assert.ok(js.includes(execFileSync('cast',['sig',s],{encoding:'utf8'}).trim().slice(2)),s);
 const expected=execFileSync('cast',['calldata','configureRandomness(address,address,uint32)','0x6e7d74fa7d5c90fef9f0512987605a6d546181bb','0x52deaa1c84233f7bb8c8a45baede41091c616506','500000'],{encoding:'utf8'}).trim();
 const nodes=new Map([...html.matchAll(/id="([^"]+)"/g)].map(x=>[x[1],{}]));const ctx={document:{getElementById:id=>nodes.get(id)},localStorage:{getItem:()=>null},crypto:webcrypto};vm.createContext(ctx);vm.runInContext(js,ctx);assert.equal(vm.runInContext('payload',ctx),expected);assert.equal(nodes.get('send').disabled,true);
});
test('read-only live dual RPC simulation, no wallet available',{timeout:180000},async()=>{
 const nodes=new Map([...html.matchAll(/id="([^"]+)"/g)].map(x=>[x[1],{}]));const ctx={document:{getElementById:id=>nodes.get(id)},window:{location:{origin:'https://islands-kappa.vercel.app'}},localStorage:{getItem:()=>null},crypto:webcrypto,Date,URL,AbortSignal,setTimeout,clearTimeout,fetch:(u,o)=>fetch(u,{...o,headers:{...o.headers,Accept:'application/json','User-Agent':'ISLANDS-ReadOnly-Review/1.0'}})};vm.createContext(ctx);vm.runInContext(js,ctx);await nodes.get('check').onclick();assert.match(nodes.get('status').textContent,/Both simulations passed|Already configured/);assert.equal(nodes.get('send').disabled,true);console.log(nodes.get('status').textContent);
});

test('immediate progress feedback before RPC completes',async()=>{const nodes=new Map([...html.matchAll(/id="([^"]+)"/g)].map(x=>[x[1],{}]));const ctx={document:{getElementById:id=>nodes.get(id)},window:{location:{origin:'https://islands-kappa.vercel.app'}},localStorage:{getItem:()=>null},crypto:webcrypto,Date,URL,AbortSignal,setTimeout,clearTimeout,fetch:()=>new Promise(()=>{})};vm.createContext(ctx);vm.runInContext(js,ctx);void nodes.get('check').onclick();assert.match(nodes.get('status').textContent,/Checking finalized Base inventory/);assert.equal(nodes.get('check').disabled,true);assert.equal(nodes.get('send').disabled,true);});

test('transient fetch failure retries read-only RPC, no wallet call',async()=>{const nodes=new Map([...html.matchAll(/id="([^"]+)"/g)].map(x=>[x[1],{}]));let n=0;const ctx={document:{getElementById:id=>nodes.get(id)},localStorage:{getItem:()=>null},crypto:webcrypto,Date,URL,AbortSignal,setTimeout:(fn)=>{fn();return 0},clearTimeout:()=>{},fetch:async()=>{if(++n===1)throw Error('Fetch is aborted');return {ok:true,status:200,json:async()=>({result:'0x2105'})};}};vm.createContext(ctx);vm.runInContext(js,ctx);assert.equal(await vm.runInContext("rpc(urls[0],'eth_chainId')",ctx),'0x2105');assert.equal(n,2);assert.equal(nodes.get('send').disabled,true);});
