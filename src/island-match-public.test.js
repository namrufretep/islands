import test from 'node:test';
import assert from 'node:assert/strict';
import {makeMatchProfileHandler} from '../api/island-match-profile.js';
import {takeMatchSlot} from '../server/island-match-rate-limit.js';
const env={ISLANDS_MATCH_PROFILE_ENABLED:'true',ISLANDS_MATCH_PUBLIC_ENABLED:'true',ISLANDS_MATCH_TEST_FID:'42'};
const req={method:'POST',headers:{origin:'https://islands-kappa.vercel.app',authorization:'Bearer token'},body:{fid:999}};
const run=async(handler,request=req)=>{const res={code:200,headers:{},setHeader(k,v){this.headers[k]=v;},status(c){this.code=c;return this;},end(){return this;},json(v){this.body=v;return this;}};await handler(request,res);return res;};
test('public import uses authenticated FID, not body; requires quota before fetch',async()=>{
 const seen=[];const handler=makeMatchProfileHandler({env,verifyJwt:async p=>{assert.equal(p.domain,'islands-kappa.vercel.app');return {sub:'123'};},takeSlot:async id=>{seen.push(['slot',id]);return true;},fetchProfile:async id=>{seen.push(['fetch',id]);return {bio:'art',activity:'music'};}});
 const r=await run(handler);assert.equal(r.code,200);assert.deepEqual(seen,[['slot',123],['fetch',123]]);assert.equal(r.headers['Cache-Control'],'private, no-store');
});
test('public import fails closed without authentication, correct origin or a shared quota',async()=>{
 const never=async()=>{assert.fail('provider must not be called');};
 const handler=(extra={})=>makeMatchProfileHandler({env,verifyJwt:async()=>({sub:'123'}),takeSlot:async()=>false,fetchProfile:never,...extra});
 assert.equal((await run(handler(),{...req,method:'GET'})).code,405);
 assert.equal((await run(handler(),{...req,headers:{...req.headers,origin:'https://other.example'}})).code,403);
 assert.equal((await run(handler({verifyJwt:async()=>{throw Error();}}))).code,401);
 assert.equal((await run(handler({verifyJwt:async()=>({sub:'0'})}))).code,401);
 const limited=await run(handler());assert.equal(limited.code,429);assert.equal(limited.headers['Retry-After'],'60');
 assert.equal((await run(handler({takeSlot:async()=>{throw Error();}}))).code,503);
 assert.equal((await run(handler({env:{...env,ISLANDS_MATCH_PUBLIC_ENABLED:'false'}}))).code,403);
 assert.equal((await run(handler({env:{...env,ISLANDS_MATCH_PROFILE_ENABLED:'false'}}))).code,503);
});
test('quota uses opaque subject and fixed server RPC, rejects bad configuration or response',async()=>{
 const e={ISLANDS_WISHLIST_DB_URL:'https://example.supabase.co',ISLANDS_WISHLIST_SERVICE_KEY:'test-secret'};
 const keys=[];const f=async(url,opts)=>{assert.equal(url,'https://example.supabase.co/rest/v1/rpc/islands_match_take_slot');assert.equal(opts.redirect,'error');const {p_subject_hash}=JSON.parse(opts.body);assert.match(p_subject_hash,/^[0-9a-f]{64}$/);keys.push(p_subject_hash);return new Response('true');};
 assert.equal(await takeMatchSlot(42,e,f),true);await takeMatchSlot(42,e,f);await takeMatchSlot(43,e,f);
 assert.equal(keys[0],keys[1]);assert.notEqual(keys[0],keys[2]);
 await assert.rejects(takeMatchSlot(42,{...e,ISLANDS_WISHLIST_DB_URL:'https://example.evil.com'},f));
 await assert.rejects(takeMatchSlot(42,e,async()=>new Response('{}')));
 await assert.rejects(takeMatchSlot(42,e,async()=>new Response('',{status:404})));
});
