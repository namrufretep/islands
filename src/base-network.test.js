import test from 'node:test';
import assert from 'node:assert/strict';
import {ensureBase} from './base-network.js';
test('already on Base: no switch prompt',async()=>{const calls=[];await ensureBase(async x=>{calls.push(x.method);return '0x2105';});assert.deepEqual(calls,['eth_chainId']);});
test('wrong network switches to Base and checks result',async()=>{let chain='0x1';const calls=[];await ensureBase(async x=>{calls.push(x.method);if(x.method==='eth_chainId')return chain;assert.deepEqual(x.params,[{chainId:'0x2105'}]);chain='0x2105';});assert.deepEqual(calls,['eth_chainId','wallet_switchEthereumChain','eth_chainId']);});
test('unknown network adds Base, switches if needed, verifies',async()=>{let chain='0x1',added=false;await ensureBase(async x=>{if(x.method==='eth_chainId')return chain;if(x.method==='wallet_switchEthereumChain'){if(!added)throw Object.assign(Error('unknown'),{code:4902});chain='0x2105';return;}assert.equal(x.method,'wallet_addEthereumChain');assert.equal(x.params[0].chainId,'0x2105');assert.deepEqual(x.params[0].rpcUrls,['https://mainnet.base.org']);added=true;});assert.equal(chain,'0x2105');});
test('rejected switch or unchanged network cannot proceed',async()=>{await assert.rejects(ensureBase(async x=>{if(x.method==='eth_chainId')return '0x1';throw Object.assign(Error('rejected'),{code:4001});}),/rejected/);await assert.rejects(ensureBase(async()=> '0x1'),/not selected/);});

test('network switch failures explain the safe manual path and never request an approval or mint',async()=>{
 for(const [code,message] of [[4200,/Select Base mainnet/],[-32601,/Select Base mainnet/],[-32002,/already open/],[4001,/rejected/]]){
  const calls=[];
  await assert.rejects(ensureBase(async({method})=>{calls.push(method);if(method==='eth_chainId')return '0x1';throw {code};}),message);
  assert.deepEqual(calls,['eth_chainId','wallet_switchEthereumChain']);
 }
});
test('network read and user prompt time out without attempting payment or repeated switches',async()=>{
 const options={readTimeout:15,promptTimeout:15};
 const calls=[];
 await assert.rejects(ensureBase(async({method})=>{calls.push(method);return new Promise(()=>{});},()=>{},options),/network lookup timed out/);
 assert.deepEqual(calls,['eth_chainId']);
 calls.length=0;
 await assert.rejects(ensureBase(async({method})=>{calls.push(method);return method==='eth_chainId'?'0x1':new Promise(()=>{});},()=>{},options),/network request timed out/);
 assert.deepEqual(calls,['eth_chainId','wallet_switchEthereumChain']);
});
test('Base selected by adding network needs no second switch, including nested unknown-chain error',async()=>{
 let chain='0x1';const calls=[];
 await ensureBase(async({method})=>{calls.push(method);if(method==='eth_chainId')return chain;if(method==='wallet_switchEthereumChain')throw {code:-32603,data:{originalError:{code:4902}}};assert.equal(method,'wallet_addEthereumChain');chain='0x2105';});
 assert.deepEqual(calls,['eth_chainId','wallet_switchEthereumChain','wallet_addEthereumChain','eth_chainId','eth_chainId']);
});
