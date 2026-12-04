import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {releaseMode} from './release-mode.js';
test('explicit Farcaster match test cannot open paid main-app routes',()=>{
 const source=readFileSync(new URL('./main.js',import.meta.url),'utf8');
 assert.match(source,/const nativeMatchTest=new URLSearchParams\(location.search\).get\('find'\)==='1'/);
 assert.match(source,/const release=releaseMode\(nativeMatchTest\?\{\}:import.meta.env\)/);
 assert.match(source,/if\(nativeMatchTest\)\{openIsland\(match.record,null,\{fromIndex:true,fromMatch:true\}\);return;\}/);
 assert.deepEqual(releaseMode({}),{live:false,ownerTips:false,recovery:false});
 const view=readFileSync(new URL('./island-match-view.js',import.meta.url),'utf8');
 assert.match(view,/testMode\?'VIEW UNCREATED ISLAND':'REQUEST MY ISLAND'/);
});
