import test from 'node:test';
import assert from 'node:assert/strict';
import {releaseMode} from './release-mode.js';
import {readFileSync} from 'node:fs';
test('main app defaults to pre-launch, even if individual payment flags are set',()=>{
 for(const mode of [undefined,'preview','soft-launch','LIVE','true','live ']){
  assert.deepEqual(releaseMode({VITE_ISLANDS_RELEASE_MODE:mode,VITE_ISLANDS_OWNER_TIPS_ENABLED:'true',VITE_ISLANDS_RECOVERY_ENABLED:'true',VITE_ISLANDS_KEY_CHECKOUT_ENABLED:'true'}),{live:false,ownerTips:false,recovery:false});
 }
});
test('live mode alone does not activate tips or recovery',()=>{
 assert.deepEqual(releaseMode({VITE_ISLANDS_RELEASE_MODE:'live'}),{live:true,ownerTips:false,recovery:false});
 assert.deepEqual(releaseMode({VITE_ISLANDS_RELEASE_MODE:'live',VITE_ISLANDS_OWNER_TIPS_ENABLED:'true',VITE_ISLANDS_RECOVERY_ENABLED:'true'}),{live:true,ownerTips:true,recovery:true});
});
test('main entry point applies pre-launch gates to mint, rewards, recovery and owner tips',()=>{
 const source=readFileSync(new URL('./main.js',import.meta.url),'utf8');
 assert.match(source,/const keyCheckoutConfig=release\.live\?checkoutConfig\(import\.meta\.env\):null/);
 assert.match(source,/mountRewardApproval\([^\n]+config:keyCheckoutConfig/);
 assert.match(source,/mountRewardClaim\([^\n]+config:keyCheckoutConfig/);
 assert.match(source,/release\.recovery\?import\.meta\.env\.VITE_ISLANDS_COLLECTION_ADDRESS:undefined/);
 assert.match(source,/if\(!release\.ownerTips\|\|tipBusy\|\|tipSubmitted\)return/);
 assert.match(source,/if\(!release\.ownerTips\)\{/);
});
