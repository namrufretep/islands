import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateRegionCatalog,assertRegionalTotal} from './flexible-catalog.js';
test('all regional choices match exact metadata labels and prepared edition counts',()=>{
 const plan=JSON.parse(readFileSync(new URL('../public/launch/release-plan.json',import.meta.url)));
 const catalog=JSON.parse(readFileSync(new URL('../public/launch/region-catalog.json',import.meta.url)));
 const rows=validateRegionCatalog(catalog,plan.editions.length);
 assert.equal(rows.length,12);
 const actual=new Map();
 for(const e of plan.editions)actual.set(e.mint_region,(actual.get(e.mint_region)||0)+1);
 assert.equal(rows.length,actual.size);
 for(const r of rows)assert.equal(r.preparedEditions,actual.get(r.label));
 assertRegionalTotal(Object.fromEntries(rows.map(r=>[r.label,BigInt(r.preparedEditions)])),BigInt(plan.editions.length));
 console.log('Verified regional inventory:',rows.map(r=>r.label+': '+r.preparedEditions).join(' | '));
});
test('reject incomplete, duplicated or inconsistent regions',()=>{
 assert.throws(()=>assertRegionalTotal({'Europe':4n,'Pacific':2n},7n));
 assert.throws(()=>assertRegionalTotal({'Europe':-1n},-1n));
 assert.throws(()=>validateRegionCatalog({version:1,total:4,regions:[{label:'Europe',preparedEditions:2},{label:'Europe',preparedEditions:2}]},4));
 assert.throws(()=>validateRegionCatalog({version:1,total:4,regions:[{label:'Europe ',preparedEditions:4}]},4));
 assertRegionalTotal({'Europe':0n,'Pacific':2n},2n);
});
