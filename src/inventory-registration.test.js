import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registrationReview} from '../scripts/prepare-inventory-registration.mjs';
import {expectedIslands,expectedEditions} from './review-inventory-test-helper.js';
const raw=()=>readFileSync(new URL('../public/launch/release-plan.json',import.meta.url));
test('all approved preview editions get canonical registration-only review entries',()=>{
 const review=registrationReview(raw());
 assert.equal(review.islands,expectedIslands);assert.equal(review.editions,expectedEditions);
 assert.equal(review.registeredOnchain,0);assert.equal(review.collectionAddress,null);assert.equal(review.publicMintApproved,false);
 assert.equal(review.randomAllocation,'not_selected');
 for(const e of review.registrations){
  assert.equal(e.registration.function,'registerEdition');
  const [id,south,uri,hash]=e.registration.args;
  assert.equal(e.tokenId,id*2-(south?0:1));assert.ok(uri.endsWith(e.artworkId+'.json'));assert.match(hash,/^0x[0-9a-f]{64}$/);
 }
});
test('registration review rejects duplicate, incomplete, already released, or noncanonical inventory',()=>{
 for(const mutate of [p=>p.editions.push(p.editions[0]),p=>p.editions[0].release_status='released',p=>p.editions[0].metadata_uri='https://invalid.example/a',p=>p.editions[0].token_id=p.editions[1].token_id]){
  const p=JSON.parse(raw());mutate(p);assert.throws(()=>registrationReview(JSON.stringify(p)));
 }
});
