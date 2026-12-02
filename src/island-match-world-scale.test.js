import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rankWorldIslands} from './island-match-world.js';
test('full real-world index ranks deterministically with bounded results and no missing-art bias',()=>{
 const rows=JSON.parse(readFileSync(new URL('../public/data/world-islands.json',import.meta.url),'utf8'));
 const review=JSON.parse(readFileSync(new URL('../public/data/island-index-review.json',import.meta.url),'utf8'));
 const aliases=new Set([...review.curatedAliases,...Object.keys(review.duplicateOf)]);
 const candidates=rows.filter(r=>!aliases.has(r.sourceId)).map(r=>({key:r.sourceId,name:r.name,country:r.countryCode,geography:{latitude:r.latitude},editions:[]}));
 assert.ok(candidates.length>160000);
 const inputs={bio:'polar snow',activity:'travel',palette:['blue'],seed:'test'};
 const start=performance.now();const a=rankWorldIslands(inputs,candidates);const elapsed=performance.now()-start;
 assert.equal(a.length,40);assert.equal(new Set(a.map(x=>x.key)).size,40);assert.ok(a.every(x=>x.state==='missing'&&x.score>0));
 assert.deepEqual(a.map(x=>x.key),rankWorldIslands(inputs,[...candidates].reverse()).map(x=>x.key));
 console.log('Real-world index:',candidates.length,'candidates; first pass',Math.round(elapsed),'ms on CI runner (not a mobile benchmark)');
});
