import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const css=readFileSync(new URL('./island-match.css',import.meta.url),'utf8');
const lum=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
const contrast=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
test('match card tags and explanation explicitly override global Atlas dark text and meet AA contrast',()=>{
 assert.match(css,/\.page #islandMatch \.im-result \.im-themes span\{color:#d9e7dc!important;background:#29434c!important/);
 assert.match(css,/\.page #islandMatch \.im-result \.im-explanation :is\(ul,li,li span,li strong\)\{color:#e0e9e3!important/);
 assert.ok(contrast('#d9e7dc','#29434c')>=4.5);
 assert.ok(contrast('#e0e9e3','#1e343e')>=4.5);
 assert.ok(contrast('#edf2ed','#1e343e')>=4.5);
});

test('discovery result uses the ISLANDS typewriter family instead of serif or system UI',()=>{
 assert.match(css,/\.page #islandMatch,\.page #islandMatch :is\([^}]+\)\{font-family:"Courier New",Courier,monospace!important\}/);
 assert.doesNotMatch(css,/font-family:Georgia|system-ui,sans-serif/);
});
