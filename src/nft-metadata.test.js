import {expectedIslands,expectedEditions,additions,addedAliases} from './review-inventory-test-helper.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';

const read=name=>JSON.parse(readFileSync(new URL(`../public/nft/${name}.json`,import.meta.url)));
test('every prepared NFT metadata URI resolves to the intended original and its traits',()=>{
 const manifest=read('manifest');assert.equal(manifest.editions.length,expectedEditions);assert.equal(new Set(manifest.editions.map(e=>e.artwork_id)).size,expectedEditions);assert.equal(manifest.release_status,'not_released');
 for(const entry of manifest.editions){
  const metadata=read(entry.artwork_id),image=new URL(metadata.image);
  assert.equal(image.protocol,'https:');assert.equal(image.origin,'https://islands-kappa.vercel.app');
  const path=new URL('../public'+image.pathname,import.meta.url);assert.ok(existsSync(path));
  assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'),entry.image_sha256);
  assert.ok(metadata.name.includes(entry.artwork_id));assert.ok(metadata.description.length>20);
  const traits=Object.fromEntries(metadata.attributes.map(t=>[t.trait_type,t.value]));
  assert.equal(traits['Artwork ID'],entry.artwork_id);
  assert.equal(traits.Orientation,entry.artwork_id.endsWith('-N')?'North-Up':'South-Up');
  assert.equal(new URL(metadata.external_url).searchParams.get('edition'),entry.artwork_id);
 }
});
test('collection metadata declares the preferred 10% recipient without claiming enforcement',()=>{
 const collection=read('collection'),manifest=read('manifest');
 assert.equal(collection.seller_fee_basis_points,1000);
 assert.equal(collection.fee_recipient,'0x69d77152842eff2642af99cde5b8513e7c77b1b3');
 assert.equal(manifest.preferred_creator_fee_recipient,'0x69d77152842eff2642af99cde5b8513e7c77b1b3');
 assert.equal(manifest.creator_fee_enforcement,'not_configured');
});

test('contract metadata exposes approved OpenSea collection logo and banner',()=>{
 const collection=read('collection');
 const assets={image:'opensea-logo.png',banner_image:'opensea-desktop.png',featured_image:'opensea-desktop.png'};
 for(const [field,name] of Object.entries(assets)){
  const url=new URL(collection[field]);
  assert.equal(url.origin,'https://islands-kappa.vercel.app');
  assert.equal(url.pathname,'/launch/branding/'+name);
  assert.ok(existsSync(new URL('../public'+url.pathname,import.meta.url)));
 }
 assert.ok(existsSync(new URL('../public/launch/branding/opensea-mobile.png',import.meta.url)));
});
