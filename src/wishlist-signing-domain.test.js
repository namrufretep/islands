import test from 'node:test';
import assert from 'node:assert/strict';
import {requestSigningDomain} from '../server/wishlist-signing-domain.js';
import {wishlistMessage} from './wishlist.js';
import {verifyMessage} from 'viem';
import {privateKeyToAccount} from 'viem/accounts';
const branch='islands-git-launch-collector-pool-wishlist-namrufretep1.vercel.app';
const deployment='islands-example-namrufretep1.vercel.app';
const production='islands-kappa.vercel.app';
const env={VERCEL_ENV:'preview',VERCEL_URL:deployment,VERCEL_BRANCH_URL:branch,VERCEL_PROJECT_PRODUCTION_URL:production};
const req=(host,origin='https://'+host)=>({headers:{host,origin}});
test('allows only exact deployment or branch hostname and matching HTTPS origin',()=>{
 for(const host of [branch,deployment])assert.equal(requestSigningDomain(req(host),env),host);
 for(const host of [production,'evil.vercel.app',branch+'.evil.com',branch+'\nAction: approve'])assert.throws(()=>requestSigningDomain(req(host),env));
 assert.throws(()=>requestSigningDomain(req(branch,'https://evil.example'),env));
 assert.throws(()=>requestSigningDomain({headers:{host:branch}},env));
 assert.throws(()=>requestSigningDomain(req(branch),{}));
 assert.throws(()=>requestSigningDomain({headers:{...req('evil.vercel.app').headers,'x-forwarded-host':branch}},env));
});
test('production excludes preview aliases',()=>{
 const prod={VERCEL_ENV:'production',VERCEL_URL:'islands-production-example.vercel.app',VERCEL_PROJECT_PRODUCTION_URL:production};
 assert.equal(requestSigningDomain(req(production),prod),production);
 assert.throws(()=>requestSigningDomain(req(branch),prod));
});
test('real ECDSA wishlist signature cannot be replayed across hostnames',async()=>{
 const account=privateKeyToAccount('0x'+'01'.repeat(32)); // public deterministic test key, never funded
 const payload={action:'request',wallet:account.address,nonce:'a'.repeat(32),issuedAt:1700000000000,name:'Aogashima',country:'Japan'};
 const signature=await account.signMessage({message:wishlistMessage(payload,branch)});
 assert.equal(await verifyMessage({address:account.address,message:wishlistMessage(payload,branch),signature}),true);
 assert.equal(await verifyMessage({address:account.address,message:wishlistMessage(payload,production),signature}),false);
});
