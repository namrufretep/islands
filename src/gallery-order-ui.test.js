import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('Gallery defaults to recent mints and re-sorts before pagination',()=>{
 const source=readFileSync(new URL('./main.js',import.meta.url),'utf8');
 assert.match(source,/<select id="gallerySort" aria-label="Sort gallery"><option value="recent">Recent mints/);
 assert.match(source,/galleryInventory\(publishedEditions,previewEditions,\{administrator,sort\}\)/);
 assert.match(source,/\$\('gallerySort'\)\.onchange=\(\)=>\{galleryPage=0;renderGallery\(\)\}/);
 assert.match(source,/e\.chain\.mintBlock=String\(mint\.blockNumber\);e\.chain\.mintLogIndex=mint\.logIndex/);
});
test('Find Your Island retains Farcaster and adds a distinct X composer with native handoff',()=>{
 const source=readFileSync(new URL('./island-match-view.js',import.meta.url),'utf8');
 assert.match(source,/share\.textContent='Share on Farcaster'/);
 assert.match(source,/shareX\.textContent='Share on X/);
 assert.match(source,/shareX\.href=matchXShareUrl\(/);
 assert.match(source,/sdk\.actions\.openUrl\(shareX\.href\)/);
 assert.match(source,/actions\.append\(next,share,shareX\)/);
});
