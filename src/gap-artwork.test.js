import {expectedIslands,expectedEditions,additions,addedAliases} from './review-inventory-test-helper.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const source=readFileSync(new URL('./main.js',import.meta.url),'utf8');
const value=name=>JSON.parse(source.match(new RegExp('const '+name+'=(.*?);'))[1]);
const config=JSON.parse(readFileSync(new URL('../data/collections/gaps-000309-000316/geography-validation.json',import.meta.url)));

test('the eight existing registry gaps each gain two originals without adding map entries',()=>{
 const registry=value('registry'),ids=value('draftIds'),editions=value('previewEditions');
 assert.equal(config.length,8);assert.equal(registry.length,expectedIslands);assert.equal(Object.keys(ids).length,expectedIslands);assert.equal(editions.length,expectedEditions);
 assert.ok(registry.every(r=>ids[r[0]]));
 const backgrounds=new Set(),directions=new Set();
 for(const c of config){
  assert.equal(ids[c.name],c.id);assert.equal(registry.filter(r=>r[0]===c.name).length,1);
  assert.equal(c.reference_checked,true);assert.equal(c.political_boundaries,false);
  assert.ok(c.area_km2>0);assert.ok(c.coastline_points>100);
  const pair=editions.filter(e=>e.islandId===c.id);assert.equal(pair.length,2);
  const hashes=[];
  for(const e of pair){
   const png=readFileSync(new URL('../public'+e.image,import.meta.url));
   const meta=JSON.parse(readFileSync(new URL('../public'+e.image.replace(/\.png$/,'.json'),import.meta.url)));
   assert.equal(meta.canvas_px,2048);assert.equal(meta.dpi_target,300);assert.equal(meta.palette.length,7);
   assert.equal(meta.orientation_degrees,e.id.endsWith('-S')?180:0);
   assert.ok(meta.land_coverage_fraction>=.995);assert.equal(meta.art_version,'4.8-bouvet-chromatic');
   const hash=createHash('sha256').update(png).digest('hex');assert.equal(hash,meta.artwork_sha256);hashes.push(hash);
   if(['000314','000315','000316'].includes(c.id)){assert.equal(meta.water_type,'Freshwater');assert.match(meta.attribution,/OpenStreetMap/)}
   backgrounds.add(meta.background);directions.add(meta.lighting.azimuth_degrees);
  }
  assert.notEqual(hashes[0],hashes[1]);
 }
 assert.equal(backgrounds.size,16);assert.equal(directions.size,8);
 assert.equal(value('islandFacts')['Herreninsel'].area,2.4);
 assert.equal(value('draftTraits')['New Guinea'][0],'Melanesia');
});
