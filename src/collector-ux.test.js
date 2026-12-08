import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
test('collector checkout explicitly separates approval and receipt-confirmed purchase',()=>{
 const source=read('./flexible-checkout-view.js');
 for(const term of ['Approval complete · NFT NOT minted · Next: mint','Continue to mint','You have NOT purchased an NFT','You save','You pay','Transaction details','View My Islands','validateFlexibleBrowserQuote(payload,s)','executeFlexiblePlan','markPurchase(finalResult,r.wallet)','markAllowance(r.p.action,r.wallet,JSON.stringify(r.selectionInput))'])assert.ok(source.includes(term),term);
 assert.match(source,/if\(result.kind==='allowance'\)\{\s*markAllowance/);
 assert.match(source,/selection!==JSON.stringify\(getSelection\(\)\)/);
});
test('mint page prioritizes checkout and provides direct free matching and staking shortcuts',()=>{
 const source=read('./main.js');
 assert.ok(source.indexOf('id="flexibleCheckoutReview"')<source.indexOf('id="islandMatch"'));
 for(const term of ['data-match-link','id="mintVerifyStake"','Check my staking discount','You save','fresh quote at checkout'])assert.ok(source.includes(term),term);
});
