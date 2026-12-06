import test from 'node:test';
import assert from 'node:assert/strict';
import {keccak256} from 'viem';
import {inspectWallet,walletDiagnosticText,readMintSwitches} from './wallet-diagnostics.js';
import {readBaseAtomicCapability} from './wallet-capabilities.js';
const account='0x'+'12'.repeat(20),code='0x6000',blockHash='0x'+'ab'.repeat(32);
const deployment={collection:'0x'+'34'.repeat(20),collectionCodeHash:keccak256(code)};
function mock(overrides={}){
 const calls=[];
 const provider={request:async({method,params})=>{calls.push({method,params});const value=overrides[method]??({eth_chainId:'0x2105',eth_accounts:[account],wallet_getCapabilities:{'0x2105':{atomic:{status:'supported'}}}})[method];if(value instanceof Error)throw value;return typeof value==='function'?value(params):value;}};
 return {provider,calls};
}
const rpc=(changes={})=>({getChainId:async()=>8453,getBlock:async()=>({number:100n,hash:blockHash}),getBytecode:async()=>code,readContract:async()=>false,...changes});
test('wallet diagnosis does not request eth_call or signing from Farcaster',async()=>{
 const {provider,calls}=mock();
 const r=await inspectWallet({provider,account,source:'farcaster',clients:[]});
 assert.equal(r.source,'Farcaster');assert.equal(r.chain.value,'8453');assert.equal(r.accounts.value,true);assert.equal(r.capabilities.value,'supported');
 assert.deepEqual(calls.map(c=>c.method).sort(),['eth_accounts','eth_chainId','wallet_getCapabilities'].sort());
 assert.match(walletDiagnosticText(r),/Mint status: unavailable/);
});
test('invalid params retries only optional chain list, never changes chain or account',async()=>{
 const {provider,calls}=mock({wallet_getCapabilities:params=>{if(params.length===2)throw Object.assign(Error('invalid params'),{code:-32602});return {'0x2105':{atomic:{status:'supported'}}};}});
 assert.equal(await readBaseAtomicCapability(provider,account),'supported');
 assert.deepEqual(calls.map(c=>c.params),[[account,['0x2105']],[account]]);
});
test('unsupported, upgrade ready and missing capability remain distinct',async()=>{
 for(const [response,expected] of [[Object.assign(Error('unsupported'),{code:-32601}),'Unavailable (-32601)'],[{'0x2105':{atomic:{status:'ready'}}},'Wallet upgrade required'],[{},'Not reported']]){
  const {provider,calls}=mock({wallet_getCapabilities:response});const r=await inspectWallet({provider,account,clients:[]});assert.ok(walletDiagnosticText(r).includes(expected));assert.ok(!walletDiagnosticText(r).includes('eligible for combined'));assert.equal(calls.filter(c=>c.method==='wallet_getCapabilities').length,1);
 }
});
test('two public Base RPCs must agree on pinned runtime, common block and both switch states',async()=>{
 assert.deepEqual(await readMintSwitches([rpc(),rpc()],deployment),{block:'100',states:[false,false]});
 assert.match(walletDiagnosticText({source:'Farcaster',chain:{ok:true,value:'8453'},accounts:{ok:true,value:true},capabilities:{ok:true,value:'unsupported'},mint:{ok:true,value:await readMintSwitches([rpc(),rpc()],deployment)}}),/Paid mint: CLOSED/);
 for(const changed of [{readContract:async()=>true},{getBytecode:async()=>'0x6001'},{getBlock:async()=>({number:100n,hash:'0x'+'cd'.repeat(32)})},{getChainId:async()=>1},{readContract:async()=>null}]){
  await assert.rejects(readMintSwitches([rpc(),rpc(changed)],deployment));
 }
});
