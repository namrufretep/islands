import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sharedInventoryReview} from '../scripts/prepare-shared-inventory.mjs';
import {normalizeSelection} from './key-checkout.js';
import {expectedEditions} from './review-inventory-test-helper.js';
const raw=()=>readFileSync(new URL('../public/launch/release-plan.json',import.meta.url));
test('all editions share Discovery, Destination and exactly one Expedition region',()=>{
 const p=sharedInventoryReview(raw());
 assert.equal(p.editions,expectedEditions);assert.equal(p.discoveryExpected,expectedEditions);
 assert.equal(p.destinationExpected,expectedEditions);assert.equal(p.directOnly,0);
 assert.equal(p.publicMintApproved,false);assert.equal(p.collectionAddress,null);
 const regional=p.regionalExpected.flatMap(r=>r.tokenIds);
 assert.equal(regional.length,expectedEditions);assert.equal(new Set(regional).size,expectedEditions);
 for(const e of p.entries){
  assert.equal(e.region,normalizeSelection({mode:'regional',regionLabel:e.regionLabel}).region);
  assert.deepEqual(e.configuration.map(c=>c.function),['setEditionRegion','setRandomEligibility','setMintOffer']);
  assert.deepEqual(e.configuration[1].args,[e.tokenId,true]);
  assert.equal(e.configuration[2].args[2],'750000000000000000000000');
 }
});
test('refuses missing, ambiguous or different orientation regions',()=>{
 for(const region of ['', '  Europe','Different region']){
  const p=JSON.parse(raw());p.editions[0].region=region;
  assert.throws(()=>sharedInventoryReview(JSON.stringify(p)));
 }
});
