import test from 'node:test';
import assert from 'node:assert/strict';
import {galleryInventory,inventoryCounts,ownedEditions} from './gallery-inventory.js';
test('public gallery contains only confirmed minted editions, never unreleased placeholders',()=>{
 const previews=[{id:'000001-N',status:'Preview'}];
 const published=[{id:'000002-N',status:'Collected'}, {id:'000003-N',chain:{verified:false,minted:true}},{id:'000004-N',chain:{verified:true,minted:false}},{id:'000005-N',chain:{verified:true,minted:true}}];
 assert.deepEqual(galleryInventory(published,previews).map(e=>e.id),['000005-N']);
 assert.equal(galleryInventory([],previews).length,0);
 assert.equal(galleryInventory(published,previews,{administrator:true}).length,5);
});
test('administrator sees all prepared artwork while published metadata wins ID collisions',()=>{
 const preview={id:'000001-N',status:'Preview'},minted={id:'000001-N',chain:{verified:true,minted:true}};
 assert.deepEqual(galleryInventory([minted],[preview],{administrator:true}),[minted]);
});

test('backfilled islands return to their numbered position before pagination, N before S',()=>{
 const previews=['000399-N','000399-S','000401-N','000401-S','000444-N','000400-S','000400-N'].map(id=>({id,status:'Preview'}));
 assert.deepEqual(galleryInventory([],previews,{administrator:true}).map(e=>e.id),['000399-N','000399-S','000400-N','000400-S','000401-N','000401-S','000444-N']);
 const minted=previews.filter(e=>e.id.startsWith('000400')||e.id.startsWith('000401')).map(e=>({...e,chain:{verified:true,minted:true}}));
 assert.deepEqual(galleryInventory(minted,[]).map(e=>e.id),['000400-N','000400-S','000401-N','000401-S']);
});

test('prepared island and artwork counts do not imply issuance; verified mints counted separately',()=>{
 const previews=[{id:'000001-N',islandId:'000001'},{id:'000001-S',islandId:'000001'},{id:'000002-N',islandId:'000002'}];
 const published=[{...previews[0],chain:{verified:true,minted:true}},{...previews[1],chain:{verified:false,minted:true}}];
 assert.deepEqual(inventoryCounts(previews,published),{prepared:{islands:2,editions:3},minted:{islands:1,editions:1}});
 assert.deepEqual(inventoryCounts(previews,[]).minted,{islands:0,editions:0});
});

test('My Islands uses verified current owner, not original minter or draft labels',()=>{const a='0x'+'ab'.repeat(20),b='0x'+'cd'.repeat(20);const e=(id,owner,verified=true)=>({id,islandId:id,chain:{verified,minted:true,ownedBy:owner,mintedBy:a}});const items=[e('1',b),e('2',a),e('3',a,false)];assert.deepEqual(ownedEditions(items,a.toUpperCase().replace('0X','0x')).map(x=>x.id),['2']);assert.deepEqual(ownedEditions(items,b).map(x=>x.id),['1']);assert.deepEqual(ownedEditions(items,''),[]);});

test('recent gallery uses verified original issuance blocks and log indexes, not artwork IDs or ownership snapshot blocks',()=>{
 const e=(id,name,block,log)=>({id,name,chain:{verified:true,minted:true,mintBlock:block,mintLogIndex:log,block:'999999999'}});
 const entries=[e('000529-S','Zulu','100',3),e('000001-N','Alpha','200',1),e('000002-S','Beta','200',8),e('000010-N','Gamma',undefined,null)];
 assert.deepEqual(galleryInventory(entries,[]).map(e=>e.id),['000002-S','000001-N','000529-S','000010-N']);
 assert.deepEqual(galleryInventory(entries,[],{sort:'oldest'}).map(e=>e.id),['000529-S','000001-N','000002-S','000010-N']);
 assert.deepEqual(galleryInventory(entries,[],{sort:'name-asc'}).map(e=>e.name),['Alpha','Beta','Gamma','Zulu']);
 assert.deepEqual(galleryInventory(entries,[],{sort:'name-desc'}).map(e=>e.name),['Zulu','Gamma','Beta','Alpha']);
 assert.deepEqual(galleryInventory(entries,[],{sort:'id-desc'}).map(e=>e.id),['000529-S','000010-N','000002-S','000001-N']);
 assert.equal(entries[0].id,'000529-S','sorting must not mutate inputs');
});
test('recent admin gallery puts verified minted editions first and unminted artworks afterward',()=>{
 const previews=[{id:'000001-N',name:'A'},{id:'000002-N',name:'B'},{id:'000003-N',name:'C'}];
 const minted={...previews[2],chain:{verified:true,minted:true,mintBlock:'200',mintLogIndex:4}};
 assert.deepEqual(galleryInventory([minted],previews,{administrator:true}).map(e=>e.id),['000003-N','000001-N','000002-N']);
 assert.deepEqual(galleryInventory([minted],previews,{administrator:true,sort:'id-asc'}).map(e=>e.id),['000001-N','000002-N','000003-N']);
});
