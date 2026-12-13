import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeFunctionData} from 'viem';
import {OWNER_RELEASE_PIN as p,OWNER_DIRECT_EVIDENCE} from './flexible-owner-release.js';
import {flexibleBrowserConfig,readFlexibleSnapshot} from './flexible-browser-checkout.js';
import {USDC_ASSET,USDC_INITIAL_PRICES,checkoutAssets,mintPriceText,assertUsdcImplementation,usdcReadOnlyPreview} from './usdc-payment.js';
import {flexibleAbi,encodePriceUpdate} from './flexible-checkout.js';
import {evaluateRequest,readFlexibleLiveConfig} from '../server/stake-verifier.js';
const raw={chainId:p.chainId,collection:p.collection,pool:p.pool,collectionCodeHash:p.collectionCodeHash,poolCodeHash:p.poolCodeHash,assets:[{...p.asset,reviewed:false}],reviewed:false,ownerAuthorization:{mode:'owner-operated-v1',stage:'all-modes',externalAudit:false,evidence:OWNER_DIRECT_EVIDENCE}};
const env={VITE_ISLANDS_RELEASE_MODE:'live',VITE_ISLANDS_FLEXIBLE_REVIEW_ENABLED:'true',VITE_ISLANDS_FLEXIBLE_SECURITY_APPROVED:'false',VITE_ISLANDS_FLEXIBLE_TRANSACTIONS_ENABLED:'true',VITE_ISLANDS_FLEXIBLE_RECOVERY_APPROVED:'false',VITE_ISLANDS_KEY_CHECKOUT_ENABLED:'false',VITE_ISLANDS_FLEXIBLE_OWNER_DIRECT_ENABLED:'false',VITE_ISLANDS_FLEXIBLE_OWNER_ALL_MODES_ENABLED:'true',VITE_ISLANDS_FLEXIBLE_OWNER_RECOVERY_ENABLED:'true',VITE_ISLANDS_FLEXIBLE_OWNER_QUOTES_ENABLED:'true',VITE_ISLANDS_FLEXIBLE_DEPLOYMENT_JSON:JSON.stringify(raw)};
test('USDC is explicitly opted in; old KEY recovery remains enabled and new KEY purchases rejected',async()=>{
 const legacy=flexibleBrowserConfig(env);assert.equal(legacy.assets.length,1);assert.equal(legacy.ownerQuotes,true);
 const c=flexibleBrowserConfig({...env,VITE_ISLANDS_USDC_MINT_ENABLED:'true'});
 assert.equal(c.ownerQuotes,false);assert.equal(c.recoveryTransactions,true);assert.equal(c.assets.length,2);assert.equal(c.assets[0].address,p.asset.address);
 assert.deepEqual(checkoutAssets(c),[USDC_ASSET]);
 await assert.rejects(readFlexibleSnapshot(null,{config:c,account:'0x0000000000000000000000000000000000000123',selection:{mode:'blind'},paymentToken:p.asset.address}),/legacy-only/);
 assert.equal(flexibleBrowserConfig({...env,VITE_ISLANDS_USDC_MINT_ENABLED:'true',VITE_ISLANDS_FLEXIBLE_OWNER_ALL_MODES_ENABLED:'false'}),null);
});
test('explicit USDC preview restores real inventory access without wallet transactions',()=>{
 assert.equal(usdcReadOnlyPreview({}),null);
 assert.equal(usdcReadOnlyPreview({...env,VITE_ISLANDS_USDC_MINT_ENABLED:'true'}),null);
 const c=usdcReadOnlyPreview({VITE_ISLANDS_USDC_MINT_ENABLED:'true'});
 assert.equal(c.collection,p.collection);assert.equal(c.assets.length,2);
 assert.equal(c.authorization,'owner-operated-read-only');assert.equal(c.usdcPreview,true);
 assert.equal(c.transactions,false);assert.equal(c.checkoutTransactions,false);assert.equal(c.recoveryTransactions,false);assert.equal(c.ownerQuotes,false);
});
test('six-decimal owner price configuration is exact',()=>{
 const data=encodePriceUpdate({token:USDC_ASSET.address,enabled:true,discovery:'0.07',expedition:'0.13',destination:'0.19',decimals:6});
 const d=decodeFunctionData({abi:flexibleAbi,data});
 assert.equal(d.functionName,'configurePayment');assert.deepEqual(d.args.slice(2),Object.values(USDC_INITIAL_PRICES));
 assert.equal(mintPriceText(190000n,USDC_ASSET),'0.19 USDC');
});
test('paused discounts cannot issue a server quote or preview',async()=>{
 for(const flags of [{VITE_ISLANDS_USDC_MINT_ENABLED:'true'},{ISLANDS_STAKE_DISCOUNTS_PAUSED:'true'}]){
  assert.throws(()=>readFlexibleLiveConfig(flags),/temporarily paused/);
  for(const action of ['preview','quote','flexible-quote'])await assert.rejects(evaluateRequest({action},flags),/temporarily paused/);
 }
});
test('USDC proxy or implementation change fails closed',async()=>{
 await assert.rejects(assertUsdcImplementation({getBytecode:async()=> '0x1234',getStorageAt:async()=> '0x'+'00'.repeat(32)},USDC_ASSET,1n),/USDC contract changed/);
});
