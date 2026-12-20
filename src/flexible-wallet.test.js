import test from 'node:test';
import assert from 'node:assert/strict';
import {assertFlexibleWallet,prepareFlexibleWallet} from './flexible-wallet.js';

const address='0x'+'ab'.repeat(20),other='0x'+'cd'.repeat(20);
function fixture(chain='0x1'){
 const state={chain,accounts:[address],calls:[],messages:[]};
 const provider={async request({method,params}){
  state.calls.push(method);
  if(method==='eth_chainId')return state.chain;
  if(method==='eth_accounts')return state.accounts;
  if(method==='wallet_switchEthereumChain'){
   assert.deepEqual(params,[{chainId:'0x2105'}]);
   if(state.onSwitch)return state.onSwitch();
   state.chain='0x2105';
   return;
  }
  assert.fail('Unexpected wallet request: '+method);
 }};
 const wallet={address,provider};
 state.current=wallet;
 state.review=()=>prepareFlexibleWallet(wallet,()=>state.current,msg=>state.messages.push(msg));
 state.check=()=>assertFlexibleWallet(wallet,()=>state.current);
 return state;
}

test('review asks to switch once, confirms Base and reads the active account',async()=>{
 const s=fixture();
 await s.review();
 assert.match(s.messages[0],/Switching to Base/);
 assert.equal(s.chain,'0x2105');
 await s.review();
 assert.deepEqual(s.calls.filter(m=>m.startsWith('wallet_')),['wallet_switchEthereumChain']);
 assert.equal(s.calls.at(-1),'eth_accounts');
});
test('already on Base, uses only reads and accepts checksum casing',async()=>{
 const s=fixture('0x2105');
 s.accounts=[address.toUpperCase()];
 await s.review();
 assert.equal(s.messages.length,0);
 assert.ok(s.calls.every(m=>['eth_accounts','eth_chainId'].includes(m)));
});
test('cancelled, pending, unsupported and ineffective network changes stop review',async()=>{
 for(const [code,expected] of [[4001,/cancelled/],[-32002,/already open/],[4200,/manually/],[null,/manually/]]){
  const s=fixture();
  s.onSwitch=()=>{if(code)throw Object.assign(Error(),{code});};
  await assert.rejects(s.review(),expected);
  assert.equal(s.calls.filter(m=>m==='wallet_switchEthereumChain').length,1);
 }
});
test('different account, lost access and provider replacement stop review after a switch',async()=>{
 for(const [accounts,expected] of [[[other,address],/differs/],[[],/Unlock/]]){
  const s=fixture();
  s.onSwitch=()=>{s.chain='0x2105';s.accounts=accounts;};
  await assert.rejects(s.review(),expected);
 }
 const s=fixture();
 s.onSwitch=()=>{s.chain='0x2105';s.current={address,provider:{}};};
 await assert.rejects(s.review(),/Wallet changed/);
});
test('a later chain change blocks submission checks without another switch',async()=>{
 const s=fixture('0x2105');
 await s.review();
 s.chain='0x1';
 await assert.rejects(s.check(),/Switch your wallet to Base/);
 assert.ok(s.calls.every(m=>['eth_accounts','eth_chainId'].includes(m)));
});
