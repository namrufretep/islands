import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewPriceDraft,DEFAULT_PRICE_DRAFT} from './flexible-price-review.js';
test('draft shows exact new amounts and 25 percent discount',()=>{
 const r=reviewPriceDraft(DEFAULT_PRICE_DRAFT);
 assert.equal(r.discovery.full,'350000');assert.equal(r.discovery.discounted,'262500');assert.equal(r.expedition.discounted,'450000');assert.equal(r.destination.discounted,'750000');
});
test('draft accepts later exact changes without rounding',()=>{
 assert.equal(reviewPriceDraft({...DEFAULT_PRICE_DRAFT,destination:'1250000.5'}).destination.discounted,'937500.375');
 assert.throws(()=>reviewPriceDraft({...DEFAULT_PRICE_DRAFT,destination:'1e6'}));
});
