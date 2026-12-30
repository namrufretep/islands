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

test('unillustrated island page and match prefill the same free form without submitting',()=>{
 const source=readFileSync(new URL('./main.js',import.meta.url),'utf8');
 assert.ok(source.includes("if(!id&&!nativeMatchTest){"));
 assert.ok(source.includes("wish.onclick=()=>{show('wishlist');prefillWish(wishMatches.byRow.get(r)?.name||indexWishName(r),r[1]);};"));
 assert.ok(source.includes("show('wishlist');prefillWish(wishMatches.byRow.get(match.record)?.name||indexWishName(match.record),match.country);"));
 assert.ok(source.includes("location.hash==='#wishlist'"));
});
