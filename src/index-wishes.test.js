import test from 'node:test';
import assert from 'node:assert/strict';
import {matchWishlist,filterWishes} from './index-wishes.js';
import {mapReference} from './wish-map.js';
test('match wishes by island and country, preserve zero votes and group namesakes',()=>{
 const rows=[['Svalbard','Norway'],['Svalbard','Norway'],['Svalbard','Canada'],['Réunion','France'],['Existing','Canada']];
 const a={name:' SVALBARD ',country:'Norway',votes:0},b={name:'Reunion',country:'France',votes:3},c={name:'Missing',country:'Chile',votes:1};
 const {byRow,matched,counts}=matchWishlist(rows,[a,b,c]);
 assert.equal(counts.get(a),2);assert.equal(matched.has(c),false);
 const select=s=>filterWishes(rows,s,byRow,r=>r===rows[4]);
 assert.deepEqual(select('Requested'),[rows[0],rows[1],rows[3]]);
 assert.deepEqual(select('Not requested'),[rows[2]]);
 assert.deepEqual(select('Most wanted'),[rows[3],rows[0],rows[1]]);
});
test('Google Maps references reject arbitrary URLs and remove tracking',()=>{
 assert.equal(mapReference('https://maps.app.goo.gl/a123?tracking=1'),'https://maps.app.goo.gl/a123');
 assert.equal(mapReference('https://www.google.com/maps/place/Svalbard'),'https://www.google.com/maps/place/Svalbard');
 for(const url of ['javascript:alert(1)','https://maps.app.goo.gl.fake.test/bad','https://google.com/url?q=x','https://user@google.com/maps'])assert.equal(mapReference(url),'');
});
