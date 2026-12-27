import {expectedIslands,expectedEditions,additions,addedAliases} from './review-inventory-test-helper.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
const source=readFileSync(new URL('./main.js',import.meta.url),'utf8');
const value=name=>vm.runInNewContext('('+source.match(new RegExp('const '+name+'=(.*?);'))[1]+')');
const editions=value('previewEditions'),ids=value('draftIds'),traits=value('draftTraits'),registry=value('registry');
test('every existing island opens both distinct artwork editions and matching metadata',()=>{
 assert.equal(new Set(editions.map(e=>e.id)).size,editions.length);
 for(const [name,id] of Object.entries(ids)){
  assert.equal(registry.filter(r=>r[0]===name).length,1,name);
  assert.ok(traits[name],name+' traits');
  for(const e of ['N','S']){
   const edition=editions.find(x=>x.id===id+'-'+e);assert.ok(edition,name+' '+e);
   const image=new URL('../public'+edition.image,import.meta.url);
   assert.ok(existsSync(image),edition.image);
   const metadata=JSON.parse(readFileSync(new URL(image.href.replace(/\.png$/,'.json'))));
   assert.equal(metadata.id,id);assert.equal(metadata.edition,e);assert.equal(metadata.color_mood,edition.mood);
   if(metadata.artwork_sha256)assert.equal(createHash('sha256').update(readFileSync(image)).digest('hex'),metadata.artwork_sha256);
  }
 }
});
test('latest approved islands each appear once as a pair in the gallery',()=>{
 for(const id of ['000012','000013','000014']){
  const pair=editions.filter(x=>x.islandId===id);assert.equal(pair.length,2);
  for(const edition of pair)assert.ok(edition.image.includes('/v20261126/'));
 }
});
test('approved batch through Rapa Nui is complete and uses reviewed assets',()=>{
 assert.equal(editions.length,expectedEditions);
 for(let n=15;n<=25;n++){
  const id=String(n).padStart(6,'0'),pair=editions.filter(x=>x.islandId===id);
  assert.equal(pair.length,2);
  for(const e of pair)assert.ok(e.image.includes('/geography-20261126/'));
 }
});

test('collection through island 50 includes every unique N/S pair',()=>{
 for(let n=26;n<=50;n++){const id=String(n).padStart(6,'0');const pair=editions.filter(e=>e.islandId===id);assert.equal(pair.length,2);for(const e of pair)assert.ok(e.image.includes('/collection-20261126/'));}
});

test('freshwater collection preserves each island type and 26 distinct backgrounds',()=>{
 const backgrounds=new Set();
 for(let n=51;n<=63;n++){
  const id=String(n).padStart(6,'0'),pair=editions.filter(e=>e.islandId===id);
  assert.equal(pair.length,2);
  assert.equal(traits[pair[0].name][2],'Freshwater');
  assert.equal(traits[pair[0].name][1],n>=61?'River Island':'Lake Island');
  for(const edition of pair){
   const metadata=JSON.parse(readFileSync(new URL('../public'+edition.image.replace(/\.png$/,'.json'),import.meta.url)));
   assert.equal(metadata.water_type,'Freshwater');
   assert.equal(metadata.orientation_degrees,edition.id.endsWith('-N')?0:180);
   backgrounds.add(metadata.background);
  }
 }
 assert.equal(backgrounds.size,26);
});

test('freshwater aliases collapse into their curated island without hiding nearby islands',()=>{
 const aliases=value('curatedGeoNamesIds');
 const global=JSON.parse(readFileSync(new URL('../public/data/world-islands.json',import.meta.url)));
 assert.equal(new Set(aliases).size,aliases.length);
 assert.equal(aliases.length,273+addedAliases.size);
 assert.ok([...addedAliases].every(id=>aliases.includes(id)));
 for(const id of aliases){
  const item=global.find(x=>x.sourceId===id);assert.ok(item,id);
  if(!addedAliases.has(id))assert.ok(registry.some(r=>Number(ids[r[0]])>=51&&Math.abs(r[3]-item.latitude)<.3&&Math.abs(r[4]-item.longitude)<.3),id);
  else assert.ok(additions.some(c=>[c.source_id,...(c.source_aliases||[])].includes(id)&&ids[c.name]===c.id),id);
 }
 assert.ok(aliases.includes('geonames:3470986'));
 for(const id of ['geonames:12966122','geonames:3406525','geonames:3470985','geonames:930473'])assert.ok(!aliases.includes(id));
});

test('African collection has twelve complete pairs, distinct backgrounds and complete land terrain',()=>{
 const backgrounds=new Set(),collection=editions.filter(e=>e.collection==='African Islands');
 assert.equal(collection.length,24);
 for(let n=64;n<=75;n++){
  const id=String(n).padStart(6,'0'),pair=collection.filter(e=>e.islandId===id);assert.equal(pair.length,2);
  const hashes=[];
  for(const edition of pair){
   const metadata=JSON.parse(readFileSync(new URL('../public'+edition.image.replace(/\.png$/,'.json'),import.meta.url)));
   assert.ok(metadata.land_coverage_fraction>=.995);
   assert.equal(metadata.political_boundaries,false);assert.equal(metadata.dpi_target,300);
   assert.equal(metadata.orientation_degrees,edition.id.endsWith('-N')?0:180);
   assert.equal(metadata.water_type,n===75?'Freshwater':'Saltwater');
   if([64,72,73].includes(n))assert.ok(metadata.water_count>0,id+' crater lake');
   backgrounds.add(metadata.background);hashes.push(metadata.artwork_sha256);
  }
  assert.notEqual(hashes[0],hashes[1]);
 }
 assert.equal(backgrounds.size,24);
});

test('new geographically staged originals retain exact IDs, complete pairs and technical integrity',()=>{
 const expected=new Set(additions.map(c=>c.id));
 assert.equal(expected.size,additions.length);
 const newEditions=editions.filter(e=>Number(e.islandId)>316);
 assert.equal(newEditions.length,2*expected.size);
 assert.equal(new Set(newEditions.map(e=>e.islandId)).size,expected.size);
 for(const c of additions){
  assert.equal(ids[c.name],c.id);assert.ok(Number(c.id)>=317&&Number(c.id)<=expectedIslands);
  const pair=newEditions.filter(e=>e.islandId===c.id);assert.equal(pair.length,2);
  assert.equal(new Set(pair.map(e=>e.orientation)).size,2);
  const hashes=[];
  for(const e of pair){
   assert.equal(e.status,'Preview');
   const file=new URL('../public'+e.image,import.meta.url),png=readFileSync(file),m=JSON.parse(readFileSync(new URL(file.href.replace(/\.png$/,'.json'))));
   assert.equal(m.id,c.id);assert.equal(m.name,c.name);assert.equal(m.canvas_px,2048);assert.equal(m.dpi_target,300);if(Number(c.id)<=418&&!e.image.includes("bouvet-mineral-gap13")&&!e.image.includes("bouvet-mineral-deception")){assert.ok(m.palette_stop_count>=7);}else{assert.ok(m.palette_stop_count>=3&&m.palette_stop_count<=6);assert.equal(m.palette_with_background_count,m.palette_stop_count+1);assert.equal(m.smooth_coast,true);assert.equal(m.coastal_rim_width_px,3.4);if(Number(c.id)>=505){assert.equal(m.physical_coastline_preserved,true);assert.equal(m.physical_coastline_sha256,c.physical_coastline_sha256);assert.deepEqual(m.world_mineral_field,c.world_mineral_v2[m.edition]);}else{assert.equal(m.coastal_rim_opacity,1);if(e.image.includes("bouvet-mineral-composed")){assert.ok(m.coastal_rim_pixel_verification.core_pixels>100);assert.ok(m.coastal_rim_pixel_verification.match_fraction>.99);}else if(!e.image.includes("bouvet-mineral-gap13"))assert.ok(m.coastal_rim_changed_pixels>0);}assert.ok(m.palette.includes(m.coastal_rim_color));assert.match(m.style_reference.reference,/Bouvetøya/);}assert.ok(m.land_coverage_fraction>=.995);assert.equal(m.political_boundaries,false);assert.equal(m.orientation_degrees,e.id.endsWith('-N')?0:180);
   const hash=createHash('sha256').update(png).digest('hex');assert.equal(hash,m.artwork_sha256);hashes.push(hash);
  }
  assert.notEqual(hashes[0],hashes[1]);
 }
});

test('canonical gallery source order remains ascending across recovered IDs',()=>{assert.deepEqual(editions.map(e=>e.id),editions.map(e=>e.id).sort());for(let n=1;n<=expectedIslands;n++){const id=String(n).padStart(6,'0');assert.ok(editions.some(e=>e.id===id+'-N'));assert.ok(editions.some(e=>e.id===id+'-S'));}});

test('Deception east repair removes the abnormal straight run without changing edition IDs',()=>{const p=new URL('../data/collections/deception-000400-revision/east-revision-report.json',import.meta.url);if(!existsSync(p))return;const r=JSON.parse(readFileSync(p));assert.ok(r.longest_east_segment_40m_after_m<2000);assert.ok(r.longest_east_segment_40m_after_m<.65*r.longest_east_segment_40m_before_m);assert.ok(r.add_overlap>=.85&&r.legacy_overlap>=.8);assert.ok(editions.filter(e=>e.islandId==='000400').every(e=>e.image.includes('bouvet-mineral-deception-east')));});
