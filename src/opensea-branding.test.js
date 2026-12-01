import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
const dir=new URL('../public/launch/branding/',import.meta.url);
test('approved OpenSea assets have correct upload dimensions and format',async()=>{
 for(const [name,width,height] of [['opensea-desktop',3200,1200],['opensea-mobile',2560,1440],['opensea-logo',1000,1000],['opensea-banner-logo',240,240]]){
  const info=await sharp(new URL(name+'.png',dir).pathname).metadata();
  assert.equal(info.format,'png');assert.equal(info.width,width);assert.equal(info.height,height);
 }
});
