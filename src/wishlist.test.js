import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeWish,wishlistMessage,validWishTime} from './wishlist.js';
const domain='islands-kappa.vercel.app';
const p={action:'request',wallet:'0x'+'A'.repeat(40),nonce:'b'.repeat(32),issuedAt:1700000000000,name:'  São   Jorge ',country:'Portugal'};
test('normalizes Unicode, case and whitespace for unique requests',()=>{
 const a=normalizeWish(p),b=normalizeWish({...p,name:'SÃO JORGE',country:'PORTUGAL'});
 assert.equal(a.key,b.key);assert.equal(a.name,'São Jorge');assert.equal(a.wallet,p.wallet.toLowerCase());
});
test('signature binds action, identity, island, nonce and time',()=>{
 const signed=wishlistMessage(p,domain);
 for(const change of [{action:'withdraw'},{wallet:'0x'+'b'.repeat(40)},{name:'Pico'},{country:'Spain'},{nonce:'a'.repeat(32)},{issuedAt:p.issuedAt+1}])assert.notEqual(wishlistMessage({...p,...change},domain),signed);
 assert.match(signed,/No payment, approval or transaction/);
 assert.notEqual(wishlistMessage(p,'islands-preview.vercel.app'),signed);
 assert.throws(()=>wishlistMessage(p));
 assert.throws(()=>wishlistMessage(p,'evil.example\nAction: approve'));
});
test('rejects injection, missing territory, invalid nonce and wallet',()=>{
 for(const change of [{name:'<script>'},{name:'Name\n<script>'},{country:''},{nonce:'x'.repeat(32)},{wallet:'0x123'},{action:'pay'}])assert.throws(()=>normalizeWish({...p,...change}));
});
test('time window rejects stale and future signed requests',()=>{
 assert.equal(validWishTime(p.issuedAt,p.issuedAt+300000),true);
 assert.equal(validWishTime(p.issuedAt,p.issuedAt+300001),false);
 assert.equal(validWishTime(p.issuedAt,p.issuedAt-30001),false);
});
