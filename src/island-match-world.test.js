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

test('music and technology steer the physical island selection even without art',()=>{
 const small={...a,key:'geonames:11',geography:{latitude:45,area:2},editions:[]};
 const large={...a,key:'geonames:12',geography:{latitude:45,area:2000},editions:[]};
 const music=rankWorldIslands({bio:'violinist composer',activity:'concert music'},[large,small]);
 assert.equal(music[0].key,small.key);assert.equal(music[0].score,75);
 assert.equal(music[0].story.theme,'music & composition');
 assert.match(music[0].reasons.join(' '),/Recent casts.*Profile interests/);
 const tech=rankWorldIslands({bio:'developer',activity:'coding software'},[small,large]);
 assert.equal(tech[0].key,large.key);assert.equal(tech[0].story.theme,'building & structure');
});
test('recent casts outweigh conflicting bio and color matching is explicitly symbolic',()=>{
 const small={...a,key:'geonames:21',geography:{area:3,latitude:72},editions:[]};
 const large={...a,key:'geonames:22',geography:{area:3000,latitude:10},editions:[]};
 const results=rankWorldIslands({bio:'music',activity:'coding',palette:['orange']},[small,large]);
 assert.equal(results[0].key,large.key);assert.equal(results[0].score,60);
 assert.match(results[0].reasons.join(' '),/not actual island colors/);
 const unknown=rankWorldIslands({palette:['orange']},[{...a,geography:{area:null,latitude:null}}])[0];
 assert.equal(unknown.score,0);assert.equal(unknown.story.theme,'discovery');
});
