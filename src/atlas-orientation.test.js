import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeLongitude,displayPoint,tileAddress,worldCopies,minimumAtlasZoom,orientationLabel} from './atlas-orientation.js';
test('longitude repeats indefinitely in both directions',()=>{
 for(const turns of [-100,-4,-1,0,1,4,100])assert.equal(normalizeLongitude(27+360*turns),27);
 assert.equal(normalizeLongitude(180),-180);assert.equal(normalizeLongitude(-181),179);
});
test('south up rotates both axes, preserves center on round trip',()=>{
 for(const [lat,lon] of [[65,-18],[-54,3],[0,179.5],[-80,-179]]){
  assert.deepEqual(displayPoint(lat,lon,true),[-lat,-lon]);
  assert.deepEqual(displayPoint(...displayPoint(lat,lon,true),true),[lat,lon]);
 }
 assert.equal(orientationLabel(false),'North-Up');assert.equal(orientationLabel(true),'South-Up');
});
test('tiles wrap horizontally and south-up reverses both raster addresses',()=>{
 for(let z=1;z<=10;z++){
  const n=2**z;
  for(const x of [-2*n-1,-1,0,n-1,n,n+1,3*n+1]){
   const y=Math.floor(n/3),north=tileAddress({x,y,z}),south=tileAddress({x,y,z},true);
   assert.ok(north.x>=0&&north.x<n);
   assert.equal(south.x,n-1-north.x);assert.equal(south.y,n-1-y);
   assert.deepEqual(tileAddress(south,true),north);
  }
 }
});
test('every repeated marker has identical geographic identity and south-up position',()=>{
 const north=worldCopies(37,179),south=worldCopies(37,179,true);
 assert.equal(north.length,5);assert.equal(south.length,5);
 assert.ok(north.every(([lat,lon])=>lat===37&&normalizeLongitude(lon)===179));
 assert.ok(south.every(([lat,lon])=>lat===-37&&normalizeLongitude(lon)===-179));
 assert.equal(north[2][1],179);assert.equal(south[2][1],-179);
 assert.equal(minimumAtlasZoom(390,620),1.5);
 assert.equal(minimumAtlasZoom(1440,620),2.5);
});
test('south-up raster addresses and local pixel rotation agree with projected geographic marker',()=>{
 for(const [lat,lon] of [[51.5,0.12],[-35,151],[20,-179.9],[64,-21],[-54,3]])for(let z=1;z<=8;z++){
  const n=2**z,project=(lat,lon)=>[(lon+180)/360*n,(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*n];
  const [x,y]=project(lat,lon),[sx,sy]=project(...displayPoint(lat,lon,true));
  const north={x:Math.floor(x),y:Math.floor(y),z},south={x:Math.floor(sx),y:Math.floor(sy),z};
  assert.deepEqual(tileAddress(south,true),north);
  assert.ok(Math.abs((sx-south.x)+(x-north.x)-1)<1e-9);
  assert.ok(Math.abs((sy-south.y)+(y-north.y)-1)<1e-9);
 }
});

test('native illustrated atlas uses same geometry and marker projection, no tile layer',async()=>{
 const {project,flipCenter,wrap,viewBounds,LAND,WIDTH,HEIGHT}=await import('./schematic-atlas.js');
 for(const [lat,lon] of [[51.5,0.12],[-35,151],[20,-179.9],[64,-21],[-54,3]]){
  const n=project(lat,lon),south=project(lat,lon,true);
  assert.deepEqual(south,flipCenter(...n));
  assert.ok(Math.abs(flipCenter(...south)[0]-n[0])<1e-8);
  assert.ok(Math.abs(flipCenter(...south)[1]-n[1])<1e-8);
  assert.ok(Math.abs(project(lat,lon+3600)[0]-n[0])<1e-8);
 }
 assert.equal(wrap(-10),710);assert.deepEqual(viewBounds(2,0,500,200),[-248,0,500,200]);
 assert.ok(LAND.every(p=>p.every(([lon,lat])=>Math.abs(lon)<=180&&Math.abs(lat)<=90)));
 assert.equal(WIDTH,720);assert.equal(HEIGHT,360);
 const source=readFileSync(new URL('./main.js',import.meta.url),'utf8');
 assert.match(source,/createSchematicAtlas/);assert.doesNotMatch(source,/L\.tileLayer/);
 assert.match(source,/schematicAtlas\.setSouth\(atlasSouthUp\)/);
 assert.match(source,/onSelect:row=>openIsland\(row,null,\{fromIndex:true\}\)/);
});

test('pinch expands about finger midpoint and permits vertical motion when zoomed',async()=>{
 const {atlasSize,gestureCenter,pinchZoom}=await import('./schematic-atlas.js');
 const rect={width:360,height:400},[w,h]=atlasSize(rect.width,rect.height,2);
 assert.equal(h,180);assert.equal(w,162);
 assert.equal(pinchZoom(2,80,160),4);assert.equal(pinchZoom(2,80,1),1);assert.equal(pinchZoom(10,20,100),12);
 assert.deepEqual(gestureCenter([360,180],{x:180,y:200},rect,2),[360,180]);
 const down=gestureCenter([360,180],{x:180,y:100},rect,2);
 const up=gestureCenter([360,180],{x:180,y:300},rect,2);
 assert.equal(down[1],225);assert.equal(up[1],135);
 assert.equal(gestureCenter([2,180],{x:360,y:200},rect,2)[0],641);
});
