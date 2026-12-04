import test from 'node:test';
import assert from 'node:assert/strict';
import {OWNER_RELEASE_PIN as p,ownerReadOnlyConfig} from './flexible-owner-release.js';
import {flexibleBrowserConfig} from './flexible-browser-checkout.js';
const raw={chainId:p.chainId,collection:p.collection,pool:p.pool,collectionCodeHash:p.collectionCodeHash,poolCodeHash:p.poolCodeHash,assets:[{...p.asset,reviewed:false}],reviewed:false,ownerAuthorization:{mode:'owner-operated-v1',stage:'read-only',externalAudit:false,evidence:p.evidence}};
const env={VITE_ISLANDS_RELEASE_MODE:'live',VITE_ISLANDS_FLEXIBLE_REVIEW_ENABLED:'true',VITE_ISLANDS_FLEXIBLE_SECURITY_APPROVED:'false',VITE_ISLANDS_FLEXIBLE_TRANSACTIONS_ENABLED:'false',VITE_ISLANDS_FLEXIBLE_RECOVERY_APPROVED:'false',VITE_ISLANDS_KEY_CHECKOUT_ENABLED:'false',VITE_ISLANDS_FLEXIBLE_DEPLOYMENT_JSON:JSON.stringify(raw)};
test('exact owner mode is explicitly unaudited and cannot send transactions',()=>{
 const c=flexibleBrowserConfig(env);assert.equal(c.authorization,'owner-operated-read-only');assert.equal(c.transactions,false);assert.equal(c.reviewed,false);assert.equal(c.assets[0].reviewed,false);assert.equal(c.externalAudit,false);
});
test('all closed switches are required; mistaken activation refuses owner mode',()=>{
 for(const key of ['VITE_ISLANDS_FLEXIBLE_SECURITY_APPROVED','VITE_ISLANDS_FLEXIBLE_TRANSACTIONS_ENABLED','VITE_ISLANDS_FLEXIBLE_RECOVERY_APPROVED','VITE_ISLANDS_KEY_CHECKOUT_ENABLED'])assert.equal(flexibleBrowserConfig({...env,[key]:'true'}),null);
 assert.equal(flexibleBrowserConfig({...env,VITE_ISLANDS_FLEXIBLE_REVIEW_ENABLED:'false'}),null);
 assert.equal(flexibleBrowserConfig({...env,VITE_ISLANDS_RELEASE_MODE:'preview'}),null);
});
test('public stage, fake audit, altered runtime or additional currency rejected',()=>{
 for(const r of [{...raw,reviewed:true},{...raw,collectionCodeHash:p.poolCodeHash},{...raw,pool:p.collection},{...raw,assets:[{...p.asset,reviewed:true}]},{...raw,assets:[...raw.assets,...raw.assets]},{...raw,ownerAuthorization:{...raw.ownerAuthorization,stage:'public'}},{...raw,ownerAuthorization:{...raw.ownerAuthorization,externalAudit:true}},{...raw,ownerAuthorization:{...raw.ownerAuthorization,evidence:'unknown'}}]){
  assert.equal(ownerReadOnlyConfig(r),null);assert.equal(flexibleBrowserConfig({...env,VITE_ISLANDS_FLEXIBLE_DEPLOYMENT_JSON:JSON.stringify(r)}),null);
 }
});
