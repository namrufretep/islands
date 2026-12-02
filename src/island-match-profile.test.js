import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchMatchProfile} from '../server/island-match-profile.js';
const json=x=>new Response(JSON.stringify(x),{headers:{'content-type':'application/json'}});
test('compatible public hub requires no API key and returns only authenticated user data',async()=>{
 const urls=[];
 const data=await fetchMatchProfile(42,'hypersnap-v2',async(url,opts)=>{
  urls.push(url);assert.deepEqual(opts.headers,{accept:'application/json'});assert.equal(opts.redirect,'error');
  return json(url.includes('/bulk/')?{users:[{fid:42,profile:{bio:{text:'art'}}}]}:{casts:[{author:{fid:42},text:'ocean'},{author:{fid:43},text:'not mine'}]});
 });
 assert.deepEqual(data,{bio:'art',activity:'ocean'});assert.equal(urls.length,2);
 assert.ok(urls.every(u=>new URL(u).origin==='https://haatz.quilibrium.com'));
});
test('raw hub filters network, FID and message type, chooses latest bio and orders casts',async()=>{
 const msg=(type,fid,body,timestamp=1,network=1)=>({data:{type,fid,network,timestamp,...body}});
 const bio=(fid,value,ts)=>msg(11,fid,{userDataBody:{type:3,value}},ts);
 const cast=(fid,text,ts,net=1)=>msg(1,fid,{castAddBody:{text}},ts,net);
 const data=await fetchMatchProfile(42,'hypersnap-v1',async(url,opts)=>{
  assert.deepEqual(opts.headers,{accept:'application/json'});
  const u=new URL(url);assert.equal(u.searchParams.get('fid'),'42');
  if(u.pathname.includes('userData'))return json({messages:[bio(42,'old',1),bio('42','new',2),bio(43,'wrong',3)]});
  assert.equal(u.searchParams.get('reverse'),'true');
  return json({messages:[cast(42,'first',1),cast(42,'latest',2),cast(43,'wrong',3),cast(42,'testnet',4,2)]});
 });
 assert.deepEqual(data,{bio:'new',activity:'latest\nfirst'});
});
test('rejects unknown source, invalid FID, errors, oversized and malformed responses',async()=>{
 const never=()=>{throw Error('must not fetch')};
 await assert.rejects(fetchMatchProfile(-1,'hypersnap-v2',never),/Invalid profile/);
 await assert.rejects(fetchMatchProfile(42,'https://evil.example',never),/Invalid profile/);
 await assert.rejects(fetchMatchProfile(42,'hypersnap-v2',async()=>new Response('',{status:429})),/429/);
 await assert.rejects(fetchMatchProfile(42,'hypersnap-v2',async()=>json({huge:'x'.repeat(270000)})),/too large/);
 await assert.rejects(fetchMatchProfile(42,'hypersnap-v1',async()=>json({oops:1})),/Invalid raw/);
});
