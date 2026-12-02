import test from 'node:test';
import assert from 'node:assert/strict';
import {rankWorldIslands,islandMatchState} from './island-match-world.js';
const geo={latitude:71,area:2,water:'Saltwater'};
const a={key:'geonames:1',name:'Uncreated',country:'A',geography:geo,editions:[]};
const b={key:'curated:B',name:'Created',country:'B',geography:geo,editions:[{id:'000001-N',orientation:'North-Up',mood:'Blue',chain:{verified:true,minted:true}}]};
test('minted and uncreated islands equally eligible, independent of artwork and status',()=>{
 const inputs={bio:'polar small',palette:['blue']};
 const matches=rankWorldIslands(inputs,[a,b],{released:true});
 assert.equal(matches.length,2);assert.equal(matches[0].score,matches[1].score);
 assert.equal(matches.find(x=>x.key===a.key).state,'missing');assert.equal(matches.find(x=>x.key===b.key).state,'collected');
 const flipped={...b,editions:[{...b.editions[0],chain:{verified:true,minted:false,available:true}}]};
 assert.deepEqual(rankWorldIslands(inputs,[a,flipped]).map(x=>x.key),matches.map(x=>x.key));
});
test('unknown geographic data never implies a geographic match; fallback explicitly exploratory',()=>{
 const result=rankWorldIslands({bio:'art'},[{...a,geography:{latitude:null,area:null}}])[0];
 assert.equal(result.score,0);assert.equal(result.story.theme,'discovery');assert.match(result.reasons[0],/exploratory/);
 assert.deepEqual(rankWorldIslands({},[a]),[]);
});
test('availability is fail closed',()=>{
 assert.equal(islandMatchState([]),'missing');assert.equal(islandMatchState([{chain:{minted:false}}],{released:true}),'unknown');
 assert.equal(islandMatchState([{chain:{verified:true,minted:false,available:true,reserved:true}}],{released:true}),'unknown');
});
