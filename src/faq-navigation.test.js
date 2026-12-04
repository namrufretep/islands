import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('FAQ is accessible from the header and nine primary navigation destinations remain',()=>{
 const source=readFileSync(new URL('./main.js',import.meta.url),'utf8');
 const header=source.match(/<header>[\s\S]*?<\/header>/)?.[0];
 const nav=source.match(/<nav aria-label="Main navigation">[\s\S]*?<\/nav>/)?.[0];
 assert.ok(header?.includes('id="faqShortcut"'));
 assert.ok(header?.includes('data-page="faq"'));
 assert.ok(!nav?.includes('data-page="faq"'));
 assert.equal((nav?.match(/<button data-page=/g)||[]).length,9);
 assert.ok(nav?.includes('data-page="wishlist"'));
 assert.ok(source.includes('<section id="faq" class="page" hidden>'));
 assert.ok(source.includes("$('faqShortcut').setAttribute('aria-current',page==='faq'?'page':'false')"));
});
