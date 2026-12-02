import {createReadStream,writeFileSync,mkdirSync} from 'node:fs';
import {createInterface} from 'node:readline';
import {islandOutline} from '../src/island-match-outline.js';
const source=process.argv[2];
if(!source)throw Error('Provide world shoreline NDJSON');
const shards=Array.from({length:32},()=>({}));let accepted=0,withheld=0;
for await(const line of createInterface({input:createReadStream(source),crlfDelay:Infinity})){
 if(!line.trim())continue;
 const {ids,geometry}=JSON.parse(line);
 if(!Array.isArray(ids)||!ids.every(id=>/^[1-9]\d{0,11}$/.test(id)))throw Error('Invalid GeoNames ID');
 let points=null;
 try{points=islandOutline(geometry)}catch{}
 if(!points){withheld+=ids.length;continue;}
 for(const id of ids){shards[Number(id)%32][id]={points,source:'GSHHG 2.3.7 · schematic reduction'};accepted++;}
}
if(!accepted)throw Error('No verified world outlines produced');
mkdirSync('public/data',{recursive:true});
for(let i=0;i<32;i++)writeFileSync('public/data/world-match-outlines-'+i+'.json',JSON.stringify(shards[i])+'\n');
console.log(JSON.stringify({accepted,withheld,shards:32}));
