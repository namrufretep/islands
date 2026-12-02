import {readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {islandOutline} from '../src/island-match-outline.js';
const source=readFileSync('src/main.js','utf8');
const ids=JSON.parse(source.match(/const draftIds=(.*?);/)[1]);
const valid=new Set(Object.values(ids));
const found=new Map(),output={};
function walk(dir){for(const e of readdirSync(dir,{withFileTypes:true})){const p=join(dir,e.name);if(e.isDirectory())walk(p);else if(/^\d{6}-.+-coastline\.geojson$/.test(e.name)){const id=e.name.slice(0,6);if(valid.has(id)){const files=found.get(id)||[];files.push(p);found.set(id,files);}}}}
walk('data/collections');
// Multiple competing coastline sources are withheld rather than guessed.
for(const [id,files] of found){if(files.length!==1)continue;try{const g=JSON.parse(readFileSync(files[0],'utf8'));const geometry=g.type==='Feature'?g.geometry:g.type==='FeatureCollection'&&g.features.length===1?g.features[0].geometry:g;const points=islandOutline(geometry);if(points)output[id]={points,source:'GSHHG / catalog coastline · schematic reduction',file:files[0]};}catch{}}
const sicily=JSON.parse(readFileSync('data/gis/000002/coastline/000002-candidate-00.geojson','utf8'));const points=islandOutline(sicily);
if(points)output['000002']={points,source:'Natural Earth · schematic reduction',file:'data/gis/000002/coastline/000002-candidate-00.geojson'};
writeFileSync('public/data/island-match-outlines.json',JSON.stringify(output)+'\n');
console.log('Prepared '+Object.keys(output).length+' geographically derived pictograms; missing outlines remain absent.');
