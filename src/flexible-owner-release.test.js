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

test('direct-only owner authorization requires exact evidence and separate opt-in, never marks audit or recovery approved',async()=>{
 const {OWNER_DIRECT_EVIDENCE}=await import('./flexible-owner-release.js');
 const r={...raw,ownerAuthorization:{...raw.ownerAuthorization,stage:'direct-only',evidence:OWNER_DIRECT_EVIDENCE}};
 const live={...env,VITE_ISLANDS_FLEXIBLE_DEPLOYMENT_JSON:JSON.stringify(r),VITE_ISLANDS_FLEXIBLE_TRANSACTIONS_ENABLED:'true',VITE_ISLANDS_FLEXIBLE_OWNER_DIRECT_ENABLED:'true'};
 const c=flexibleBrowserConfig(live);assert.equal(c.authorization,'owner-operated-direct-only');assert.equal(c.checkoutTransactions,true);assert.equal(c.transactions,false);assert.equal(c.reviewed,false);assert.equal(c.externalAudit,false);assert.equal(c.assets[0].reviewed,false);
 for(const [k,val] of [['VITE_ISLANDS_FLEXIBLE_OWNER_DIRECT_ENABLED','false'],['VITE_ISLANDS_FLEXIBLE_TRANSACTIONS_ENABLED','false'],['VITE_ISLANDS_FLEXIBLE_RECOVERY_APPROVED','true'],['VITE_ISLANDS_FLEXIBLE_SECURITY_APPROVED','true'],['VITE_ISLANDS_KEY_CHECKOUT_ENABLED','true']])assert.equal(flexibleBrowserConfig({...live,[k]:val}),null);
 for(const changed of [{...r,reviewed:true},{...r,ownerAuthorization:{...r.ownerAuthorization,evidence:'bad'}},{...r,assets:[...r.assets,...r.assets]}])assert.equal(flexibleBrowserConfig({...live,VITE_ISLANDS_FLEXIBLE_DEPLOYMENT_JSON:JSON.stringify(changed)}),null);
 const {readFlexibleSnapshot}=await import('./flexible-browser-checkout.js');
 const {executeFlexiblePlan}=await import('./flexible-transactions.js');
 await assert.rejects(readFlexibleSnapshot(null,{config:c,account:'0x0000000000000000000000000000000000000123',selection:{mode:'blind'},paymentToken:p.asset.address}),/Only Destination/);
 await assert.rejects(executeFlexiblePlan({config:c,selection:{mode:'regional'}}),/full-price direct mint/);
 await assert.rejects(executeFlexiblePlan({config:c,selection:{mode:'direct'},payload:{}}),/full-price direct mint/);
});

test('all-mode owner checkout requires separate opt-ins and recovery, does not claim independent approval',async()=>{
 const {OWNER_DIRECT_EVIDENCE}=await import('./flexible-owner-release.js');
 const r={...raw,ownerAuthorization:{...raw.ownerAuthorization,stage:'all-modes',evidence:OWNER_DIRECT_EVIDENCE}};
 const full={...env,VITE_ISLANDS_FLEXIBLE_DEPLOYMENT_JSON:JSON.stringify(r),VITE_ISLANDS_FLEXIBLE_TRANSACTIONS_ENABLED:'true',VITE_ISLANDS_FLEXIBLE_OWNER_DIRECT_ENABLED:'false',VITE_ISLANDS_FLEXIBLE_OWNER_ALL_MODES_ENABLED:'true',VITE_ISLANDS_FLEXIBLE_OWNER_RECOVERY_ENABLED:'true'};
 const c=flexibleBrowserConfig(full);assert.equal(c.authorization,'owner-operated-all-modes');assert.equal(c.checkoutTransactions,true);assert.equal(c.recoveryTransactions,true);assert.equal(c.transactions,false);assert.equal(c.reviewed,false);assert.equal(c.externalAudit,false);
 for(const [k,val] of [['VITE_ISLANDS_FLEXIBLE_OWNER_ALL_MODES_ENABLED','false'],['VITE_ISLANDS_FLEXIBLE_OWNER_RECOVERY_ENABLED','false'],['VITE_ISLANDS_FLEXIBLE_OWNER_DIRECT_ENABLED','true'],['VITE_ISLANDS_FLEXIBLE_TRANSACTIONS_ENABLED','false'],['VITE_ISLANDS_FLEXIBLE_SECURITY_APPROVED','true']])assert.equal(flexibleBrowserConfig({...full,[k]:val}),null);
 const {executeFlexiblePlan}=await import('./flexible-transactions.js');await assert.rejects(executeFlexiblePlan({config:c,selection:{mode:'blind'},payload:{}}),/Signed quotes/);
});

test('discount opt-in is separate and cannot enable direct-only or read-only signing',async()=>{
 const {OWNER_DIRECT_EVIDENCE}=await import('./flexible-owner-release.js');
 const full={...env,VITE_ISLANDS_FLEXIBLE_DEPLOYMENT_JSON:JSON.stringify({...raw,ownerAuthorization:{...raw.ownerAuthorization,stage:'all-modes',evidence:OWNER_DIRECT_EVIDENCE}}),VITE_ISLANDS_FLEXIBLE_TRANSACTIONS_ENABLED:'true',VITE_ISLANDS_FLEXIBLE_OWNER_DIRECT_ENABLED:'false',VITE_ISLANDS_FLEXIBLE_OWNER_ALL_MODES_ENABLED:'true',VITE_ISLANDS_FLEXIBLE_OWNER_RECOVERY_ENABLED:'true'};
 assert.equal(flexibleBrowserConfig(full).ownerQuotes,false);
 assert.equal(flexibleBrowserConfig({...full,VITE_ISLANDS_FLEXIBLE_OWNER_QUOTES_ENABLED:'true'}).ownerQuotes,true);
 assert.equal(flexibleBrowserConfig({...env,VITE_ISLANDS_FLEXIBLE_OWNER_QUOTES_ENABLED:'true'}),null);
});
