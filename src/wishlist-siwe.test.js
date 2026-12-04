import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSiweMessage} from 'viem/siwe';
import {verifyMessage} from 'viem';
import {privateKeyToAccount} from 'viem/accounts';
import {loginMessage,newToken,tokenHash,cookie,readToken,SESSION} from '../server/wishlist-siwe.js';
const host='islands-preview.vercel.app',account=privateKeyToAccount('0x'+'01'.repeat(32));
const row={wallet:account.address.toLowerCase(),nonce:'a'.repeat(32),issued_ms:1700000000000};
test('SIWE fields bind host, Base, wallet, nonce and expiration',async()=>{
 const message=loginMessage(host,row),p=parseSiweMessage(message);
 assert.equal(p.domain,host);assert.equal(p.uri,'https://'+host+'/');assert.equal(p.chainId,8453);
 assert.equal(p.nonce,row.nonce);assert.equal(p.address.toLowerCase(),row.wallet);
 assert.equal(p.expirationTime.getTime()-p.issuedAt.getTime(),1800000);
 const signature=await account.signMessage({message});
 assert.equal(await verifyMessage({address:account.address,message,signature}),true);
 assert.equal(await verifyMessage({address:account.address,message:loginMessage('islands-kappa.vercel.app',row),signature}),false);
});
test('session tokens are random and cookies host-only with strict protections',()=>{
 const token=newToken();assert.match(token,/^[a-f0-9]{64}$/);assert.notEqual(token,newToken());assert.notEqual(tokenHash(token),token);
 assert.equal(readToken({headers:{cookie:SESSION+'='+token}},SESSION),token);
 assert.equal(readToken({headers:{cookie:SESSION+'='+token+'; '+SESSION+'='+token}},SESSION),null);
 assert.match(cookie(SESSION,token,1800),/Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=1800$/);
});

test('client signs only the expected canonical wishlist SIWE challenge',async()=>{
 const {validateWishlistLogin}=await import('./wishlist-login.js');
 const message=loginMessage(host,row),expected={domain:host,wallet:account.address,now:row.issued_ms+1000};
 assert.equal(validateWishlistLogin(message,expected),message);
 for(const changed of [
  message.replace(host,'unrelated.example'),
  message.replace('Chain ID: 8453','Chain ID: 1'),
  message.replace('No payment or token permission.','Authorize a transfer.'),
  message+'\nResources:\n- https://unrelated.example',
  loginMessage(host,{...row,issued_ms:row.issued_ms-301000}),
  loginMessage(host,{...row,issued_ms:row.issued_ms+32000}),
  loginMessage(host,{...row,nonce:'shortnonce'})
 ])assert.throws(()=>validateWishlistLogin(changed,expected));
 assert.throws(()=>validateWishlistLogin(message,{...expected,wallet:'0x'+'ab'.repeat(20)}));
});
