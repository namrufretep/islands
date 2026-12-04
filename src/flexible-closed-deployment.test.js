import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const js=readFileSync(new URL('../public/flexible-deploy/review.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../public/flexible-deploy/index.html',import.meta.url),'utf8');
const owner='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1';
const digest=js.match(/const digest='([^']+)'/)[1];
const runtime=js.match(/const runtimeDigest='([^']+)'/)[1];
const key=js.match(/const keyDigest='([^']+)'/)[1];
function setup({wrongChain=false,reject=false,ambiguous=false,origin='https://islands-kappa.vercel.app'}={}){
 const nodes=new Map();
 for(const m of html.matchAll(/<([\w-]+)[^>]*\bid="([^"]+)"[^>]*>/g))nodes.set(m[2],{disabled:/\bdisabled\b/.test(m[0]),checked:false,textContent:'',hidden:true});
 const calls=[],storage=new Map(),data='0x'+'11'.repeat(33364),hash='0x'+'ab'.repeat(32);
 const provider={request:async x=>{calls.push(x);if(x.method==='eth_accounts'||x.method==='eth_requestAccounts')return [owner];if(x.method==='eth_chainId')return wrongChain?'0x1':'0x2105';if(x.method==='eth_sendTransaction'){if(reject)throw Object.assign(Error('rejected'),{code:4001});if(ambiguous)throw Error('disconnected');return hash;}throw Error('Unexpected wallet method');}};
 const ctx={document:{getElementById:id=>nodes.get(id)},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},window:{ethereum:provider,location:{origin}},setTimeout,clearTimeout,navigator:{locks:{request:async(k,o,fn)=>fn({})}},AbortSignal,crypto:{subtle:{digest:async(_,bytes)=>Uint8Array.from((bytes.length===33364?digest:bytes[0]===2?key:runtime).match(/../g),v=>parseInt(v,16)).buffer}},fetch:async(url,opts)=>{const x=JSON.parse(opts.body);const values={eth_chainId:'0x2105',eth_getBlockByNumber:{number:'0x100',hash:'0x'+'aa'.repeat(32)},eth_getCode:'0x02',eth_getBalance:'0xffffffffff',eth_getTransactionCount:'0x47da',eth_call:'0x03',eth_estimateGas:'0x100',eth_gasPrice:'0x2'};if(!Object.hasOwn(values,x.method))throw Error('Unexpected RPC');return {ok:true,json:async()=>({result:values[x.method]})};}};
 vm.runInNewContext(js,ctx);
 const n=id=>nodes.get(id);
 async function review(){n('creation').files=[{size:data.length,text:async()=>data}];await n('creation').onchange();await n('review').onclick();}
 return {n,calls,storage,review,data};
}
test('consent and validated file required before sending',async()=>{
 const x=setup();assert.equal(x.n('deploy').disabled,true);x.n('consent').checked=true;x.n('consent').onchange();assert.equal(x.n('deploy').disabled,true);await x.review();assert.equal(x.n('deploy').disabled,false);assert.equal(x.calls.length,0);
 await x.n('deploy').onclick();const sends=x.calls.filter(c=>c.method==='eth_sendTransaction');assert.equal(sends.length,1);assert.equal(sends[0].params[0].data,x.data);assert.equal(sends[0].params[0].from,owner);assert.equal(sends[0].params[0].value,'0x0');assert.equal(sends[0].params[0].nonce,'0x47da');assert.equal('to' in sends[0].params[0],false);await x.n('deploy').onclick();assert.equal(x.calls.filter(c=>c.method==='eth_sendTransaction').length,1);
});
test('wrong wallet chain and explicit rejection never leave a pending deployment',async()=>{for(const opts of [{wrongChain:true},{reject:true}]){const x=setup(opts);await x.review();x.n('consent').checked=true;x.n('consent').onchange();await x.n('deploy').onclick();assert.equal(x.storage.size,0);assert.equal(x.calls.filter(c=>c.method==='eth_sendTransaction').length,opts.reject?1:0);}});
test('ambiguous submission locks the deployment',async()=>{const x=setup({ambiguous:true});await x.review();x.n('consent').checked=true;x.n('consent').onchange();await x.n('deploy').onclick();assert.equal(x.storage.size,1);assert.equal(x.n('deploy').disabled,true);});

test('untrusted page origin refuses wallet connection and deployment',async()=>{const x=setup({origin:'https://example.invalid'});await x.n('wallet').onclick();assert.match(x.n('walletStatus').textContent,/official ISLANDS domain/);await x.review();x.n('consent').checked=true;x.n('consent').onchange();await x.n('deploy').onclick();assert.match(x.n('deployStatus').textContent,/official ISLANDS domain/);assert.equal(x.calls.length,0);assert.equal(x.storage.size,0);});
test('official origin wallet check is read-only',async()=>{const x=setup();await x.n('wallet').onclick();assert.match(x.n('walletStatus').textContent,/Administrator wallet on Base verified/);assert.deepEqual(x.calls.map(c=>c.method),['eth_accounts','eth_chainId']);assert.equal(x.storage.size,0);});
