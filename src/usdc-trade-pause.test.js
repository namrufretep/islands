import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import walletHandler from '../api/wallet.js';
import marketsHandler from '../api/markets.js';
test('USDC UI hides Keys navigation, disables auto-load, and keeps trading disabled',()=>{
 const source=readFileSync(new URL('./main.js',import.meta.url),'utf8');
 assert.ok(source.includes("document.querySelector('nav [data-page=\"keys\"]')?.remove()"));
 assert.ok(source.includes("if(usdcMint&&page==='keys')page='atlas'"));
 assert.ok(source.includes('if(!usdcMint)void keyPortfolio.load(next)'));
 assert.ok(source.includes('USDC swap fee to be announced'));
 assert.ok(source.includes('Trading and swapping are not enabled yet.'));
});
test('BaseFriend holdings and markets return paused response without network calls',async()=>{
 const old=process.env.VITE_ISLANDS_USDC_MINT_ENABLED;
 process.env.VITE_ISLANDS_USDC_MINT_ENABLED='true';
 try{
  for(const handler of [walletHandler,marketsHandler]){
   const res={setHeader(){},status(code){this.code=code;return this;},json(body){this.body=body;return this;}};
   await handler({method:'GET',query:{}},res);
   assert.equal(res.code,503);assert.match(res.body.error,/temporarily paused/);
  }
  // Wallet name resolution takes precedence, so pausing holdings does not disable names.
  const source=readFileSync(new URL('../api/wallet.js',import.meta.url),'utf8');
  assert.ok(source.indexOf("action==='name'")<source.indexOf('ISLANDS_KEY_HOLDINGS_PAUSED'));
 }finally{if(old===undefined)delete process.env.VITE_ISLANDS_USDC_MINT_ENABLED;else process.env.VITE_ISLANDS_USDC_MINT_ENABLED=old;}
});
