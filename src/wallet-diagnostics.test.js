import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectWallet,walletDiagnosticText} from './wallet-diagnostics.js';
const account='0x'+'12'.repeat(20);
function mock(overrides={}){
 const calls=[];
 const provider={request:async({method,params})=>{calls.push({method,params});const value=overrides[method]??({eth_chainId:'0x2105',eth_accounts:[account],wallet_getCapabilities:{'0x2105':{atomic:{status:'supported'}}},eth_call:'0x'+'0'.repeat(64)})[method];if(value instanceof Error)throw value;return value;}};
 return {provider,calls};
}
test('Base wallet diagnosis reports capabilities and mint switches without signing or sending',async()=>{
 const {provider,calls}=mock();
 const r=await inspectWallet({provider,account,source:'farcaster'});
 assert.equal(r.source,'Farcaster');assert.equal(r.chain.value,'8453');assert.equal(r.accounts.value,true);assert.equal(r.capabilities.value,'supported');assert.deepEqual(r.mint.map(x=>x.value),[false,false]);
 assert.deepEqual(calls.map(c=>c.method).sort(),['eth_accounts','eth_call','eth_call','eth_chainId','wallet_getCapabilities'].sort());
 assert.match(walletDiagnosticText(r),/Paid mint: CLOSED/);
});
test('wrong network or different account skips contract calls',async()=>{
 for(const overrides of [{eth_chainId:'0x1'},{eth_accounts:['0x'+'34'.repeat(20)]}]){
  const {provider,calls}=mock(overrides);assert.equal((await inspectWallet({provider,account})).mint,null);assert.ok(!calls.some(c=>c.method==='eth_call'));
 }
});
test('unsupported capability lookup is not presented as supported; ready does not upgrade',async()=>{
 for(const [response,expected] of [[Object.assign(Error('unsupported'),{code:-32601}),'Unavailable (-32601)'],[{'0x2105':{atomic:{status:'ready'}}},'Wallet upgrade required'],[{},'Not reported']]){
  const {provider}=mock({wallet_getCapabilities:response});const r=await inspectWallet({provider,account});assert.ok(walletDiagnosticText(r).includes(expected));assert.ok(!walletDiagnosticText(r).includes('eligible for combined'));
 }
});
test('malformed contract response never appears as closed',async()=>{
 const {provider}=mock({eth_call:'0x'});const r=await inspectWallet({provider,account});assert.ok(r.mint.every(x=>!x.ok));assert.doesNotMatch(walletDiagnosticText(r),/CLOSED/);
});
