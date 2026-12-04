import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
const js=readFileSync('public/flexible-signer-register/review.js','utf8'),html=readFileSync('public/flexible-signer-register/index.html','utf8');
test('exact selectors, address, payload and disabled initial send',()=>{
 for(const s of ['setDiscountVerifier(address)','discountVerifier()','verifierVersion()'])assert.ok(js.includes(execFileSync('cast',['sig',s],{encoding:'utf8'}).trim().slice(2)),s);
 const expected=execFileSync('cast',['calldata','setDiscountVerifier(address)','0x74276eEeB92F1bc63f3ae7289e4041C61bA781B4'],{encoding:'utf8'}).trim();
 const nodes=new Map([...html.matchAll(/id="([^"]+)"/g)].map(x=>[x[1],{}]));const ctx={document:{getElementById:id=>nodes.get(id)},localStorage:{getItem:()=>null},crypto:webcrypto};vm.createContext(ctx);vm.runInContext(js,ctx);assert.equal(vm.runInContext('payload',ctx),expected);assert.equal(nodes.get('send').disabled,true);
});
test('read-only live dual RPC simulation, production identity, no wallet available',{timeout:240000},async()=>{
 const nodes=new Map([...html.matchAll(/id="([^"]+)"/g)].map(x=>[x[1],{}]));const ctx={document:{getElementById:id=>nodes.get(id)},window:{location:{origin:'https://islands-kappa.vercel.app'}},localStorage:{getItem:()=>null},crypto:webcrypto,Date,URL,AbortSignal,setTimeout,clearTimeout,fetch:(u,o)=>fetch(u.startsWith('/')?'https://islands-kappa.vercel.app'+u:u,{...o,headers:{...o.headers,Accept:'application/json','User-Agent':'ISLANDS-ReadOnly-Review/1.0'}})};vm.createContext(ctx);vm.runInContext(js,ctx);await nodes.get('check').onclick();assert.match(nodes.get('status').textContent,/Both simulations passed|Already configured/);assert.equal(nodes.get('send').disabled,true);console.log(nodes.get('status').textContent);
});
test('production identity failure disables send before RPC',async()=>{const nodes=new Map([...html.matchAll(/id="([^"]+)"/g)].map(x=>[x[1],{}]));let n=0;const ctx={document:{getElementById:id=>nodes.get(id)},window:{location:{origin:'https://islands-kappa.vercel.app'}},localStorage:{getItem:()=>null},crypto:webcrypto,AbortSignal,fetch:async()=>{n++;return {ok:true,json:async()=>({ready:false})}}};vm.createContext(ctx);vm.runInContext(js,ctx);await nodes.get('check').onclick();assert.match(nodes.get('status').textContent,/identity not confirmed/);assert.equal(n,1);assert.equal(nodes.get('send').disabled,true);});

test('constructor initializes payment verifier version to one, registration advances to two',()=>{assert.match(js,/addr\(v\)===signer&&BigInt\(version\)===2n/);assert.match(js,/BigInt\(v\)===0n&&BigInt\(version\)===1n/);assert.match(js,/BigInt\(flags.at\(-1\)\)!==1n/);});
