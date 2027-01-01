import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {FLEXIBLE_DEFAULT_KEY} from './flexible-checkout.js';
import {discount} from './pricing.js';
test('FAQ documents flexible reference prices, discounts, reward terms and beta status',()=>{
 const source=readFileSync(new URL('./main.js',import.meta.url),'utf8');
 const faq=source.slice(source.indexOf('<section id="faq"'),source.indexOf('<article class="panel creator-support">',source.indexOf('<section id="faq"')));
 for(const price of Object.values(FLEXIBLE_DEFAULT_KEY))assert.ok(faq.includes((price/10n**18n).toLocaleString('en-US')+' $KEY'));
 for(const keys of [0,1,5,15,30,50])assert.ok(faq.includes('<dd>'+discount(keys)+'%</dd>'));
 for(const term of ['Find Your Island','Most Wanted Islands','85%','15%','100 completed paid artworks','60%','25%','10%','3%','2%','creator wallet is excluded','not active yet','Never override a wallet security warning'])assert.ok(faq.includes(term),term);
});

test('FAQ distinguishes the three mint modes and explains the checkout, recovery, match and reservation flows',()=>{
 const source=readFileSync(new URL('./main.js',import.meta.url),'utf8');
 const start=source.indexOf('<section id="faq"'),end=source.indexOf('<article class="panel creator-support">',start);
 const faq=source.slice(start,end);
 for(const term of ['Discovery · Blind Mint','Expedition · Regional Mint','Destination · Exact Mint','live checkout quote is authoritative','Approval alone is not a purchase','Reveal my island','Receive my island','no second mint payment','same original randomness','Request my island','Why this island?','Find another match','Reserve and Make an offer are not active yet','No reservation payment','not been independently audited','random mint to be open'])assert.ok(faq.includes(term),term);
});

test('reservation preview shows USDC prices and never sends payment',()=>{
 const source=readFileSync(new URL('./main.js',import.meta.url),'utf8');
 const demo=readFileSync(new URL('./reservation-preview.js',import.meta.url),'utf8');
 for(const term of ['0.21 USDC','0.05 USDC','60 minutes'])assert.ok(source.includes(term),term);
 assert.ok(demo.includes('Preview only'));
 assert.doesNotMatch(demo,/writeContract|eth_send|fetch\(|walletClient|ethereum\.request/);
});
