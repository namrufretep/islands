import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateRegionCatalog} from './flexible-catalog.js';
import {normalizeSelection} from './key-checkout.js';
import {keccak256,stringToHex} from 'viem';
test('every release-plan edition maps to exactly one canonical selectable region',()=>{
 const plan=JSON.parse(readFileSync(new URL('../public/launch/release-plan.json',import.meta.url)));
 const catalog=JSON.parse(readFileSync(new URL('../public/launch/region-catalog.json',import.meta.url)));
 const regions=validateRegionCatalog(catalog,plan.editions.length);
 assert.equal(regions.length,12);
 for(const r of regions){
  assert.equal(r.preparedEditions,plan.editions.filter(e=>e.mint_region===r.label).length);
  assert.equal(normalizeSelection({mode:'regional',regionLabel:r.label}).region,keccak256(stringToHex(r.label)));
 }
 assert.equal(regions.reduce((n,r)=>n+r.preparedEditions,0),plan.editions.length);
});
test('region catalog rejects incomplete, duplicate, or malformed pairs',()=>{
 for(const regions of [[{label:'Europe',preparedEditions:3}],[{label:'Europe',preparedEditions:2},{label:'Europe',preparedEditions:2}],[{label:' Europe',preparedEditions:4}]])assert.throws(()=>validateRegionCatalog({version:1,total:4,regions},4));
});
