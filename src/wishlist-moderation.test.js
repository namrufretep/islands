import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeModeration,moderationMessage} from './wishlist-moderation.js';
import {CREATOR_ADDRESS} from './launch-config.js';
test('moderation payload binds creator, action, wish, time and nonce',()=>{
 const domain='islands-kappa.vercel.app';
 const p={action:'approve',wallet:CREATOR_ADDRESS,nonce:'a'.repeat(32),issuedAt:123,key:'["island","country"]'};
 assert.equal(normalizeModeration(p).wallet,CREATOR_ADDRESS.toLowerCase());
 assert.notEqual(moderationMessage(p,domain),moderationMessage({...p,action:'reject'},domain));
 assert.notEqual(moderationMessage(p,domain),moderationMessage({...p,key:'another'},domain));
 for(const bad of [{wallet:'0x'+'1'.repeat(40)},{action:'list'},{key:''},{nonce:'bad'}])assert.throws(()=>normalizeModeration({...p,...bad}));
 assert.notEqual(moderationMessage(p,domain),moderationMessage(p,'islands-preview.vercel.app'));
 assert.throws(()=>moderationMessage(p));
 assert.ok(moderationMessage({...p,action:'list',key:''},domain).includes('No payment'));
});
