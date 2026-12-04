import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('Wishlist has its own navigation destination and preserves native match test isolation',()=>{
 const source=readFileSync(new URL('./main.js',import.meta.url),'utf8');
 assert.ok(source.includes('<button data-page="wishlist"><b>♡</b>Wishlist</button>'));
 assert.ok(source.includes('<section id="wishlist" class="page" hidden>'));
 assert.ok(source.includes("mountWishlist($('wishlistContent'),"));
 assert.ok(source.includes("if(nativeMatchTest){openIsland(match.record,null,{fromIndex:true,fromMatch:true});return;}show('wishlist');"));
 assert.ok(source.includes('data-page="wishlist">Most Wanted Islands'));
 const view=readFileSync(new URL('./wishlist-view.js',import.meta.url),'utf8');
 assert.ok(view.includes('parent.append(panel);'));
});
