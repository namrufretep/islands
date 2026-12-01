import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const html=readFileSync(new URL('../public/deploy-review/mobile.html',import.meta.url),'utf8');
test('mobile review embeds exact CI candidate without network fetch and allows read-only wallet connection',()=>{const data=JSON.parse(html.match(/<script type="application\/json" id="candidateData">([\s\S]*?)<\/script>/)[1]);assert.equal(createHash('sha256').update(Buffer.from(data.data.slice(2),'hex')).digest('hex'),'6b585c041f7812695a738fa28f7d4eae5a1db29e034852b7a99446e3b11a3e68');assert.match(html,/id="connect" type="button">/);assert.doesNotMatch(html,/eth_sendTransaction|personal_sign|eth_signTypedData/);assert.match(html,/eth_requestAccounts/);assert.match(html,/if\(!candidate\)/);});

test('mobile review requests Base explicitly and verifies the selected chain',()=>{assert.match(html,/wallet_switchEthereumChain/);assert.match(html,/wallet_addEthereumChain/);assert.match(html,/0x2105/);assert.match(html,/await ensureBase\(request/);assert.match(html,/Wallet changed during network switch/);});

test('read-only public check is available without wallet permission',()=>{assert.match(html,/id="publicCheck"/);assert.match(html,/fetch\('\/api\/deployment-review'/);assert.match(html,/void load\(\);void publicCheck\(\)/);});
