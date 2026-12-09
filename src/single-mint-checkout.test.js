import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('legacy checkout stays hidden on flexible deployments',()=>{
 const source=readFileSync(new URL('./main.js',import.meta.url),'utf8');
 const css=readFileSync(new URL('./impossible-atlas.css',import.meta.url),'utf8');
 assert.match(source,/<button id="mintCheckout" class="primary" disabled hidden>Review KEY mint<\/button>/);
 assert.match(source,/const legacyCheckout=Boolean\(keyCheckoutConfig&&!flexibleReviewConfig\);/);
 assert.match(source,/\$\('mintCheckout'\)\.hidden=!legacyCheckout;/);
 assert.match(source,/if\(!flexibleReviewConfig\)mountKeyCheckout\(/);
 assert.match(css,/#mintCheckout\[hidden\]\{display:none!important\}/);
});
