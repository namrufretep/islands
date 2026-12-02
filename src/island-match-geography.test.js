import test from 'node:test';
import assert from 'node:assert/strict';
import {matchGeography,geographicSignals,scoreGeography} from './island-match-geography.js';
import {rankIslandMatches} from './island-match.js';
const edition=(id,name,area,latitude,water,type)=>matchGeography({id,name,orientation:'North-Up',mood:'Stone',chain:{verified:true,minted:false,available:true}},[name,'Country','Region',latitude,0],{area},['Region',type,water]);
const lake=edition('000001-N','Lake',2,45,'Freshwater','Lake Island');
const polar=edition('000002-N','Polar',100,70,'Saltwater','Ocean Island');
const tropical=edition('000003-N','Tropical',4000,-15,'Saltwater','Sea Island');
const unknown=edition('000004-N','Unknown',null,null,null,null);
test('catalog facts support distinct geography matches including multilingual terms',()=>{
 for(const [bio,id] of [['freshwater tiny','000001-N'],['arktis schnee','000002-N'],['tropical vast','000003-N'],['озеро','000001-N']]){
  assert.equal(rankIslandMatches({bio},[lake,polar,tropical,unknown])[0].id,id);
 }
});
test('unknown facts never imply polar, small, remote or uninhabited',()=>{
 assert.equal(unknown.geography.area,null);assert.equal(unknown.geography.latitude,null);
 assert.equal(unknown.geography.settlement,null);
 assert.deepEqual(scoreGeography(unknown.geography,geographicSignals('small polar tropical remote uninhabited','')),{score:0,reasons:[]});
 assert.equal(geographicSignals('remote uninhabited','').length,0);
});
test('geography does not bypass verified availability or reservations',()=>{
 const sold={...lake,chain:{verified:true,minted:true,available:false}};
 const reserved={...lake,chain:{verified:true,minted:false,available:true,reserved:true}};
 assert.deepEqual(rankIslandMatches({bio:'freshwater'},[sold,reserved]),[]);
});
test('orientation-specific catalog colors are used without claiming actual image analysis',()=>{
 const e=matchGeography({id:'000001-S',orientation:'South-Up',mood:'Stone'},null,null,['Region','Sea Island','Saltwater',null,null,'Red','Blue','Dark','Cream']);
 assert.deepEqual(e.artworkColors,['Blue','Cream']);
 assert.equal(rankIslandMatches({palette:['blue']},[e],{preview:true})[0].id,e.id);
});
