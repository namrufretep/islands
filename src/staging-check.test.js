import test from 'node:test';
import assert from 'node:assert/strict';
import {allowedPreview,PREVIEW_HOST,runStagingChecks} from './staging-check.js';
test('diagnostic page only runs on the explicit HTTPS preview host',()=>{
 assert.equal(allowedPreview({protocol:'https:',hostname:PREVIEW_HOST}),true);
 for(const hostname of ['islands-kappa.vercel.app',PREVIEW_HOST+'.example','localhost'])assert.equal(allowedPreview({protocol:'https:',hostname}),false);
 assert.equal(allowedPreview({protocol:'http:',hostname:PREVIEW_HOST}),false);
});
test('checks preserve Preview login cookies, require no wishlist session, and make no signing calls',async()=>{
 const expected=[[200,{items:[]}],[200,{wallet:null}],[401,{error:'Sign-in challenge missing or invalid.'}],[401,{error:'Sign in to the wishlist first.'}],[400,{error:'Invalid or expired creator request.'}]];
 let i=0;
 const results=await runStagingChecks({nonce:'a'.repeat(32),request:async(path,opts)=>{
  assert.equal(opts.credentials,'same-origin');assert.equal(opts.redirect,'manual');
  if(i===3){const p=JSON.parse(opts.body);assert.equal(p.action,'vote');assert.match(p.name,/diagnostic nonexistent/);}
  const [status,data]=expected[i++];return {status,json:async()=>data};
 }});
 assert.equal(results.length,5);assert.ok(results.every(r=>r.pass));
});
test('unexpected success or proxy response stops checks',async()=>{
 let i=0;const r=await runStagingChecks({nonce:'b'.repeat(32),request:async()=>{i++;return {status:200,json:async()=>({unexpected:true})};}});
 assert.equal(i,1);assert.equal(r[0].pass,false);
});

test('active wishlist session stops before signature and vote probes',async()=>{
 let i=0;
 const r=await runStagingChecks({nonce:'c'.repeat(32),request:async()=>({status:200,json:async()=>++i===1?{items:[]}:{wallet:'0x'+'1'.repeat(40)}})});
 assert.equal(r.length,2);assert.equal(r[1].pass,false);assert.match(r[1].detail,/active wishlist session/);
});
test('preview authentication redirect reports a distinct error',async()=>{
 const r=await runStagingChecks({nonce:'d'.repeat(32),request:async()=>({status:0,type:'opaqueredirect'})});
 assert.equal(r.length,1);assert.equal(r[0].pass,false);assert.match(r[0].detail,/Preview authentication redirect/);
});
