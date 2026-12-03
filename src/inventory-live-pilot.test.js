import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {toFunctionSelector} from 'viem';
import {freshPilotCheck,requestPilot,readPilotStatus,LOCK} from '../public/inventory-pilot-review/live-pilot.js';
import {OWNER} from '../public/inventory-pilot-review/batch-review.js';
import {COLLECTION,DIGEST} from '../public/inventory-pilot-review/pilot.js';
const sha=async b=>createHash('sha256').update(b).digest('hex');
const zero='0'.repeat(64),word=n=>BigInt(n).toString(16).padStart(64,'0');
const addr=a=>'0x'+a.slice(2).padStart(64,'0');
const pool='0x948eb460cd293ea453e945fcbb6239cea5020caf';
const pin='0x'+(65490451).toString(16);
const hash='0xbdddffefaff267ab2dbec2835171bae25a6d1f48070f81deba1cf673cdeeb742';
const selectors=Object.fromEntries(['owner()','rewardPool()','keyMintEnabled()','randomMintEnabled()','issuedCount()','pendingDraws()','availableInPool(bytes32)','editions(uint256)','editionRegion(uint256)','randomEligible(uint256)','reservedEdition(uint256)','mintOffers(uint256)'].map(s=>[toFunctionSelector(s),s]));
function fixture({drift=false,enabled=false,support='supported',reject=false,unknown=false}={}){
 const entries=new Map(),calls=[];
 const storage={getItem:k=>entries.get(k)||null,setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k)};
 const shared=async x=>{
  switch(x.method){
   case 'eth_chainId':return '0x2105';
   case 'eth_getTransactionCount':return '0x47d9';
   case 'eth_blockNumber':return pin;
   case 'eth_getBlockByNumber':return {hash};
   case 'eth_getCode':return '0x6000';
   case 'eth_call':{
    const sig=selectors[x.params[0].data.slice(0,10)];assert.ok(sig,'Unknown function selector');
    if(sig==='owner()')return addr(OWNER);
    if(sig==='rewardPool()')return addr(pool);
    if(sig==='editions(uint256)')return '0x'+zero+zero;
    if(sig==='mintOffers(uint256)')return '0x'+zero+word(64)+zero;
    if(sig==='keyMintEnabled()'&&enabled)return '0x'+word(1);
    return '0x'+zero;
   }
   default:throw Error('Unexpected RPC method '+x.method);
  }
 };
 const provider={request:async x=>{
  calls.push(x);
  if(x.method==='eth_accounts')return [OWNER];
  if(x.method==='wallet_getCapabilities')return {'0x2105':{atomic:{status:support}}};
  if(x.method==='wallet_sendCalls'){
   assert.ok(storage.getItem(LOCK));assert.equal(x.params[0].atomicRequired,true);assert.equal(x.params[0].calls.length,8);assert.ok(x.params[0].calls.every(c=>c.to===COLLECTION&&c.value==='0x0'));
   if(reject)throw Object.assign(Error('Rejected'),{code:4001});
   if(unknown)throw Error('Unknown outcome');
   return {id:x.params[0].id};
  }
  if(x.method==='wallet_getCallsStatus')return {id:x.params[0],chainId:'0x2105',atomic:true,status:200,receipts:[{status:'0x1',transactionHash:'0x'+'ab'.repeat(32)}]};
  return shared(x);
 }};
 const other=async x=>drift&&x.method==='eth_getTransactionCount'?'0x47da':shared(x);
 return {provider,rpcs:[shared,other],storage,sha,delay:0,calls,confirmed:true};
}
test('real ABI selectors and closed state allow exact pilot preparation, no writes',async()=>{
 const f=fixture();const p=await freshPilotCheck(f);assert.equal(p.params[0].calls.length,8);assert.ok(!f.calls.some(c=>c.method==='wallet_sendCalls'));
});
test('pilot fails before submission for nonce drift, open mint, or lack of existing atomic support',async()=>{
 for(const opts of [{drift:true},{enabled:true},{support:'ready'}]){
  const f=fixture(opts);await assert.rejects(requestPilot(f));assert.ok(!f.calls.some(c=>c.method==='wallet_sendCalls'));assert.equal(f.storage.getItem(LOCK),null);
 }
});
test('explicit approval and duplicate protection; status still requires independent verification',async()=>{
 const f=fixture();await assert.rejects(requestPilot({...f,confirmed:false}));
 assert.equal(await requestPilot(f),'0x'+DIGEST);await assert.rejects(requestPilot(f));
 assert.equal(f.calls.filter(c=>c.method==='wallet_sendCalls').length,1);
 assert.equal((await readPilotStatus(f.provider,f.storage)).status,'reported_success_requires_dual_rpc_verification');
});
test('unknown outcome retains lock; explicit wallet rejection clears local lock',async()=>{
 for(const [opts,locked] of [[{unknown:true},true],[{reject:true},false]]){
  const f=fixture(opts);await assert.rejects(requestPilot(f));assert.equal(Boolean(f.storage.getItem(LOCK)),locked);
 }
});
