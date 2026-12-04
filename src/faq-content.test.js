import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MODE_KEY_PRICES} from './launch-config.js';
import {discount} from './pricing.js';
test('FAQ documents current prices, discounts, reward terms and pre-launch status',()=>{
 const source=readFileSync(new URL('./main.js',import.meta.url),'utf8');
 const faq=source.slice(source.indexOf('<section id="faq"'),source.indexOf('<article class="panel creator-support">',source.indexOf('<section id="faq"')));
 for(const price of Object.values(MODE_KEY_PRICES))assert.ok(faq.includes((price/10n**18n).toLocaleString('en-US')+' $KEY'));
 for(const keys of [0,1,5,15,30,50])assert.ok(faq.includes('<dd>'+discount(keys)+'%</dd>'));
 for(const term of ['Find Your Island','Most Wanted Islands','85%','15%','100 completed paid artworks','60%','25%','10%','3%','2%','creator wallet is excluded','not active yet','Never override a wallet security warning'])assert.ok(faq.includes(term),term);
});
