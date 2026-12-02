import test from 'node:test';
import assert from 'node:assert/strict';
import {privateKeyToAccount} from 'viem/accounts';
import handler from '../api/wishlist.js';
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
 assert.equal((await call({auth:'logout'},sc)).code,200);
 assert.equal((await call({...payload,nonce:'b'.repeat(32)},sc)).code,401);
 assert.equal((await call({auth:'status'},sc)).data.wallet,null);
});
