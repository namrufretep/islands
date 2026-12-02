import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {islandOutline,outlinePoints} from './island-match-outline.js';
test('Sicily real Natural Earth coastline yields 4–9 straight vertices',()=>{
 const geometry=JSON.parse(readFileSync(new URL('../data/gis/000002/coastline/000002-candidate-00.geojson',import.meta.url),'utf8'));
 const p=islandOutline(geometry);assert.ok(p&&p.length>=4&&p.length<=9);
 const north=outlinePoints(p,'North-Up',0,0,100),south=outlinePoints(p,'South-Up',0,0,100);
 assert.deepEqual(south.split(' ').map(s=>s.split(',').map(Number)),north.split(' ').map(s=>s.split(',').map(x=>-Number(x))));
});
test('no geometry or ambiguous multipolygon never produces an arbitrary icon',()=>{assert.equal(islandOutline(null),null);assert.equal(outlinePoints([[1,2]]),null);});
