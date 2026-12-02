import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('native matching test never mounts main-app paid checkout, tips or recovery',()=>{
 const source=readFileSync(new URL('./main.js',import.meta.url),'utf8');
 assert.match(source,/const nativeMatchTest=new URLSearchParams\(location.search\).get\('find'\)==='1'/);
 assert.match(source,/const keyCheckoutConfig=nativeMatchTest\?null:checkoutConfig/);
 assert.match(source,/if\(!nativeMatchTest\)mountRandomMintRecovery/);
 assert.match(source,/if\(nativeMatchTest\|\|tipBusy\|\|tipSubmitted\)return/);
 assert.match(source,/onMint:\(\)=>\{\}/);
});
