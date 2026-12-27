import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
const dir=new URL('../data/collections/next-000505-000529/review/',import.meta.url);
const approval=new URL('approval.json',dir);
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
test('World Minerals II approval pins all 50 exact artwork and metadata bytes and unmodified geographic evidence',()=>{
 if(!existsSync(approval))return;
 const a=JSON.parse(readFileSync(approval)),g=JSON.parse(readFileSync(new URL('geography-validation.json',dir)));
 assert.equal(a.source_artifact_id,17961893873);
 assert.equal(a.release_status,'preview_only_not_registered');
 assert.equal(a.editions.length,50);assert.equal(g.length,25);
 const ids=Array.from({length:25},(_,i)=>String(505+i).padStart(6,'0')).flatMap(id=>[id+'-N',id+'-S']);
 assert.deepEqual(a.editions.map(e=>e.id),ids);
 assert.equal(new Set(a.editions.map(e=>e.sha256)).size,50);
 assert.equal(new Set(g.flatMap(c=>['N','S'].map(d=>c.palettes[d][1]))).size,50);
 for(const c of g){
   assert.equal(hash(new URL(c.id+'-'+c.slug+'-coastline.geojson',dir)),c.physical_coastline_sha256);
   if(c.coastline_capture)assert.equal(createHash('sha256').update(gunzipSync(readFileSync(new URL(c.coastline_capture,dir)))).digest('hex'),c.coastline_capture_sha256);
 }
 for(const e of a.editions){
   const image=new URL('../public'+e.image,import.meta.url);
   assert.equal(hash(image),e.sha256);
   assert.equal(hash(new URL(image.href.replace(/\.png$/,'.json'))),e.metadata_sha256);
 }
 assert.equal(g.find(c=>c.id==='000512').artistic_coastline_rounding.artistic_points,161);
 if(a.revision){assert.equal(a.revision.id,'000520');assert.equal(a.revision.source_artifact_id,17990438286);assert.deepEqual(a.geographic_review_required,[]);const b=g.find(c=>c.id==='000520');assert.ok(b.area_km2>20&&b.area_km2<27);assert.equal(hash(new URL('000520-benguerraisland-coastline.original.json',dir)),b.coastline_revision.previous_gshhg_sha256);assert.ok(b.area_validation_note.includes('25 km²'));assert.equal(a.revision.previous_editions.length,2);const audit=JSON.parse(readFileSync(new URL('geographic-review.json',dir)));assert.equal(audit.length,4);assert.ok(audit.slice(0,3).every(x=>x.source_polygon_exact_vertex_match));}else assert.ok(g.find(c=>c.id==='000520').area_validation_note.includes('independent coastline/area review required before release'));
});
