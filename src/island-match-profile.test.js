import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchMatchProfile} from '../server/island-match-profile.js';
test('uses fixed Neynar endpoints and returns only own bounded public bio and casts',async()=>{
 const urls=[];
 const data=await fetchMatchProfile(42,'server-key',async(url,opts)=>{
  urls.push(url);assert.equal(opts.headers['x-api-key'],'server-key');assert.equal(opts.redirect,'error');
  return {ok:true,json:async()=>url.includes('/bulk/')?{users:[{fid:42,profile:{bio:{text:'art'}}}]}:{casts:[{author:{fid:42},text:'ocean'},{author:{fid:43},text:'not mine'}]}};
 });
 assert.deepEqual(data,{bio:'art',activity:'ocean'});assert.equal(urls.length,2);
 assert.ok(urls.every(u=>new URL(u).origin==='https://api.neynar.com'));
 await assert.rejects(fetchMatchProfile(-1,'x',()=>{throw Error('must not fetch')}));
});
