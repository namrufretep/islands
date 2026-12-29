import test from 'node:test';
import assert from 'node:assert/strict';
import {privateKeyToAccount} from 'viem/accounts';
import handler from '../api/wishlist.js';
import moderation from '../api/wishlist-admin.js';
import {moderationMessage} from './wishlist-moderation.js';
import {CREATOR_ADDRESS} from './launch-config.js';
import {CHALLENGE,SESSION,tokenHash} from '../server/wishlist-siwe.js';
const host='islands-preview.vercel.app',other='islands-preview-other.vercel.app';
const a=privateKeyToAccount('0x'+'01'.repeat(32)),b=privateKeyToAccount('0x'+'02'.repeat(32));
test('wishlist handler authenticates real signatures, rejects unauthorized writes and replays, revokes sessions',async t=>{
 const env={ISLANDS_WISHLIST_ENABLED:'true',ISLANDS_WISHLIST_DB_URL:'https://db.example',ISLANDS_WISHLIST_SERVICE_KEY:'test-key',VERCEL_ENV:'preview',VERCEL_URL:host,VERCEL_BRANCH_URL:other,ISLANDS_BASE_RPC_A:undefined};
 const old=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
 for(const [k,v] of Object.entries(env)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
 t.after(()=>{for(const [k,v] of Object.entries(old)){if(v===undefined)delete process.env[k];else process.env[k]=v;}});
 const rows=new Map(),used=new Set();let writes=0;
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  if(url.startsWith('https://db.example/rest/v1/islands_wishes?'))return Response.json([]);
  assert.ok(url.startsWith('https://db.example/rest/v1/rpc/'));
  assert.equal(options.headers.apikey,'test-key');assert.equal(options.redirect,'error');
  const p=JSON.parse(options.body),name=url.split('/').pop();
  let result=null;
  if(name==='islands_wishlist_list')result=[];
  else if(name==='islands_wishlist_auth_op'){
   const row=rows.get(p.p_hash),valid=row&&row.domain===p.p_domain;
   if(p.p_op==='challenge'){result={wallet:p.p_wallet,nonce:p.p_nonce,issued_ms:Date.now(),domain:p.p_domain,kind:'challenge'};rows.set(p.p_hash,result);}
   else if(p.p_op==='challenge_read'&&valid&&row.kind==='challenge')result=row;
   else if(p.p_op==='session'&&valid&&row.kind==='session')result=row;
   else if(p.p_op==='exchange'&&valid&&row.kind==='challenge'){rows.delete(p.p_hash);result={...row,kind:'session'};rows.set(p.p_new_hash,result);}
   else if(p.p_op==='logout'&&valid)rows.delete(p.p_hash);
  }else if(name==='islands_wishlist_session_write'){
   const row=rows.get(p.p_hash);
   if(!row||row.kind!=='session'||row.domain!==p.p_domain||row.wallet!==p.p_wallet)result='unauthorized';
   else if(used.has(p.p_wallet+p.p_nonce))return new Response('{}',{status:409});
   else{used.add(p.p_wallet+p.p_nonce);writes++;result='pending_review';}
  }else throw Error('Unexpected RPC');
  return Response.json(result);
 });
 const call=async(body,cookies='',domain=host,origin='https://'+domain,method='POST')=>{
  const result={headers:{},code:0,data:null};
  const res={setHeader(k,v){result.headers[k]=v;},status(n){result.code=n;return this;},json(v){result.data=v;return this;},end(){return this;}};
  await handler({method,headers:{host:domain,origin,cookie:cookies,'content-type':'application/json'},body},res);
  return result;
 };
 const getCookie=(r,name)=>[r.headers['Set-Cookie']].flat().find(x=>x?.startsWith(name+'='))?.split(';')[0];
 const payload={action:'request',wallet:a.address,nonce:'a'.repeat(32),issuedAt:Date.now(),name:'Aogashima',country:'Japan'};
 assert.equal((await call(null,'',host,'https://'+host,'GET')).code,200);
 assert.equal((await call(payload)).code,401);
 assert.equal((await call({auth:'challenge',wallet:a.address},'',host,'https://evil.example')).code,400);
 const ch=await call({auth:'challenge',wallet:a.address});assert.equal(ch.code,200);
 const cc=getCookie(ch,CHALLENGE);assert.ok(cc);
 const wrong=await b.signMessage({message:ch.data.message});
 assert.equal((await call({auth:'verify',signature:wrong},cc)).code,401);
 const signature=await a.signMessage({message:ch.data.message});
 assert.equal((await call({auth:'verify',signature},cc,other)).code,401);
 const auth=await call({auth:'verify',signature},cc);assert.equal(auth.code,200);
 assert.equal(auth.data.wallet,a.address.toLowerCase());
 const sc=getCookie(auth,SESSION);assert.ok(sc);assert.ok(rows.has(tokenHash(sc.split('=')[1])));
 assert.equal((await call({auth:'verify',signature},cc)).code,401);
 assert.equal((await call({...payload,wallet:b.address},sc)).code,401);
 assert.equal((await call(payload,sc,other)).code,401);
 assert.equal((await call(payload,sc)).code,200);
 assert.equal((await call(payload,sc)).code,409);assert.equal(writes,1);
 // Exchange a genuine second-wallet challenge while the first wallet session exists.
 const nextChallenge=await call({auth:'challenge',wallet:b.address},sc);
 assert.equal(nextChallenge.code,200);
 const nextCookie=getCookie(nextChallenge,CHALLENGE);assert.ok(nextCookie);
 const nextSig=await b.signMessage({message:nextChallenge.data.message});
 const nextAuth=await call({auth:'verify',signature:nextSig},sc+'; '+nextCookie);
 assert.equal(nextAuth.code,200);assert.equal(nextAuth.data.wallet,b.address.toLowerCase());
 const nextSession=getCookie(nextAuth,SESSION);assert.ok(nextSession);assert.notEqual(nextSession,sc);
 assert.equal((await call({auth:'status'},sc)).data.wallet,null);
 assert.equal((await call({...payload,nonce:'c'.repeat(32)},sc)).code,401);
 assert.equal((await call({...payload,nonce:'d'.repeat(32)},nextSession)).code,401);
 assert.equal((await call({...payload,wallet:b.address,nonce:'e'.repeat(32)},nextSession)).code,200);
 assert.equal(writes,2);
 assert.equal((await call({auth:'logout'},nextSession)).code,200);
 assert.equal((await call({auth:'status'},nextSession)).data.wallet,null);
 assert.equal((await call({...payload,wallet:b.address,nonce:'f'.repeat(32)},nextSession)).code,401);
 assert.equal((await call({auth:'logout'},sc)).code,200);
 assert.equal((await call({...payload,nonce:'b'.repeat(32)},sc)).code,401);
 assert.equal((await call({auth:'status'},sc)).data.wallet,null);
});

test('noncreator cannot list, approve or reject by impersonation, even with a genuine signature',async t=>{
 const env={ISLANDS_WISHLIST_ENABLED:'true',ISLANDS_WISHLIST_DB_URL:'https://db.example',ISLANDS_WISHLIST_SERVICE_KEY:'test-key',VERCEL_ENV:'preview',VERCEL_URL:host,ISLANDS_BASE_RPC_A:undefined};
 const old=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
 for(const [k,v] of Object.entries(env)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
 t.after(()=>{for(const [k,v] of Object.entries(old)){if(v===undefined)delete process.env[k];else process.env[k]=v;}});
 let dbCalls=0;
 t.mock.method(globalThis,'fetch',async()=>{dbCalls++;throw Error('Unauthorized request must not reach DB');});
 const call=async(body,origin='https://'+host)=>{
  const result={code:0,data:null};
  const res={setHeader(){},status(n){result.code=n;return this;},json(v){result.data=v;return this;},end(){return this;}};
  await moderation({method:'POST',headers:{host,origin,'content-type':'application/json'},body},res);
  return result;
 };
 for(const [i,action] of ['list','approve','reject'].entries()){
  const p={action,wallet:CREATOR_ADDRESS,nonce:String(i+1).repeat(32),issuedAt:Date.now(),key:action==='list'?'':'test-island'};
  const signature=await b.signMessage({message:moderationMessage(p,host)});
  assert.equal((await call({...p,wallet:b.address,signature})).code,400);
  assert.equal((await call({...p,signature})).code,401);
  assert.equal((await call({...p,signature},'https://evil.example')).code,400);
 }
 assert.equal(dbCalls,0);
 process.env.ISLANDS_WISHLIST_ENABLED='false';
 assert.equal((await call({})).code,503);
 assert.equal(dbCalls,0);
});

test('production wishlist accepts pasted whitespace but remains closed without explicit enablement and credentials',async t=>{
 const env={ISLANDS_WISHLIST_ENABLED:'true\n',ISLANDS_WISHLIST_DB_URL:'https://db.example/',ISLANDS_WISHLIST_SERVICE_KEY:' service-test\n'};
 const previous=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
 t.after(()=>{for(const [k,v] of Object.entries(previous)){if(v===undefined)delete process.env[k];else process.env[k]=v;}});
 Object.assign(process.env,env);
 let calls=0;
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  calls++;const u=new URL(url);if(u.searchParams.get('select').startsWith('map_url,'))return Response.json({},{status:400});assert.equal(u.pathname,'/rest/v1/islands_wishes');assert.equal(u.searchParams.get('select'),'name,country,artwork_id,approved,islands_wish_votes(count)');assert.equal(u.searchParams.has('approved'),false);assert.equal(options.headers.apikey,'service-test');
  return Response.json([{name:'Example',country:'Vietnam',approved:true,artwork_id:null,islands_wish_votes:[{count:0}]},{name:'Svalbard',country:'Norway',approved:false,artwork_id:null,islands_wish_votes:[{count:2}],wallet:'private'}]);
 });
 const res={setHeader(){},status(code){this.code=code;return this;},json(data){return data;}};
 assert.deepEqual(await handler({method:'GET'},res),{maps:false,items:[{name:'Svalbard',country:'Norway',approved:false,artwork_id:null,votes:2},{name:'Example',country:'Vietnam',approved:true,artwork_id:null,votes:0}]});
 assert.equal(res.code,200);
 for(const key of Object.keys(env)){
  process.env[key]=' ';
  await handler({method:'GET'},res);assert.equal(res.code,503);
  process.env[key]=env[key];
 }
 assert.equal(calls,2);
});
