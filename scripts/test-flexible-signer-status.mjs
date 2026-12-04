import test from 'node:test';
import assert from 'node:assert/strict';
import {generatePrivateKey,privateKeyToAccount} from 'viem/accounts';
import handler,{EXPECTED_SIGNER,signerStatus} from '../api/flexible-signer-status.js';
test('exact public signer identity and production-only derivation',()=>{
 assert.equal(EXPECTED_SIGNER.toLowerCase(),'0x74276eeeb92f1bc63f3ae7289e4041c61ba781b4');
 const secret=generatePrivateKey(),expected=privateKeyToAccount(secret).address;
 const env={VERCEL_ENV:'production',ISLANDS_FLEXIBLE_SIGNER_PRIVATE_KEY:secret};
 const out=signerStatus(env,expected);
 assert.equal(out.ready,true);assert.equal(out.signer,expected);assert.ok(!JSON.stringify(out).includes(secret));assert.equal(out.mintActivation,false);
 assert.equal(signerStatus(env).reason,'address_mismatch');
 assert.equal(signerStatus({...env,VERCEL_ENV:'preview'},expected).reason,'production_only');
 assert.equal(signerStatus({VERCEL_ENV:'production'}).reason,'missing_secret');
 assert.equal(signerStatus({...env,ISLANDS_FLEXIBLE_SIGNER_PRIVATE_KEY:'0x'+'0'.repeat(64)},expected).ready,false);
});
test('endpoint rejects arbitrary signing requests',()=>{let code,body;const res={setHeader(){},status(n){code=n;return this;},json(x){body=x;}};handler({method:'POST',body:{message:'untrusted'}},res);assert.equal(code,405);assert.deepEqual(body,{ready:false,reason:'method_not_allowed'});});

test('MetaMask export with or without prefix resolves same address',()=>{const secret=generatePrivateKey(),expected=privateKeyToAccount(secret).address;for(const value of [secret,secret.slice(2),' '+secret.slice(2)+'\n']){const out=signerStatus({VERCEL_ENV:'production',ISLANDS_FLEXIBLE_SIGNER_PRIVATE_KEY:value},expected);assert.equal(out.ready,true);assert.equal(out.signer,expected);assert.ok(!JSON.stringify(out).includes(secret.slice(2)));}assert.equal(signerStatus({VERCEL_ENV:'production',ISLANDS_FLEXIBLE_SIGNER_PRIVATE_KEY:'wrong'}).reason,'invalid_secret_format');});
