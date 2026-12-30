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

import {indexWishName,finnishPlaces,placeLabel} from './index-wishes.js';
test('location-specific votes and legacy ambiguity',()=>{
 const rows=[['Aadolfinsaari','Finland','Kangasala',61.51853,24.14401,'geonames:10060460'],['Aadolfinsaari','Finland','Vesilahti',61.32316,23.2991,'geonames:10084957']];
 const legacy={name:'Aadolfinsaari',country:'Finland',votes:2};
 const wishes=rows.map(r=>({...legacy,name:indexWishName(r)}));
 assert.notEqual(wishes[0].name,wishes[1].name);
 assert.equal(matchWishlist(rows,[legacy]).byRow.size,0);
 const m=matchWishlist(rows,wishes);
 for(const r of rows)assert.equal(m.byRow.get(r).name,indexWishName(r));
 assert.match(placeLabel(rows[0]),/Kangasala/);
 assert.equal(finnishPlaces([['a','b'],'a.0,2.1']).get('geonames:12'),'b');
});

test('specific request does not reassign an old vote to its namesake',()=>{const rows=[1,2].map(n=>['Test','Finland','',1,2,'geonames:'+n]);const m=matchWishlist(rows,[{name:'Test',country:'Finland'},{name:indexWishName(rows[0]),country:'Finland'}]);assert.equal(m.byRow.size,1);assert.ok(m.byRow.has(rows[0]));});
