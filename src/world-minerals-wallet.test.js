import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {OWNER,COLLECTION,JOURNAL,validatePackage,walletIdentity,journal,sendBatch,attachHash,receiptEvidence,nextBatch,storeIncluded,getIncluded,feeEth} from '../public/world-minerals-registration/wallet-guard.js';
const raw=await readFile(new URL('../public/world-minerals-registration/registration.json',import.meta.url));
const plan=await validatePackage(raw);
const HASH='0x'+'ab'.repeat(32), BLOCK='0x'+'cd'.repeat(32);
function env({accounts=[OWNER],chain='0x2105',error,hash=HASH,locked=false}={}){
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};
 let requests=[];
 const provider={request:async ({method,params})=>{requests.push({method,params});if(method==='eth_accounts')return accounts;if(method==='eth_chainId')return chain;if(method==='eth_sendTransaction'){if(error)throw error;return hash;}throw Error('Unexpected request');}};
 const lockManager={request:async (name,options,fn)=>fn(locked?null:{name})};
 const args={provider,storage,lockManager,plan,number:1,fresh:async ()=>15n,stillAuthorized:()=>true};
 return {storage,provider,requests,args};
}
test('exact immutable package and all 50 canonical tokens',async()=>{assert.equal(plan.batches[0].editions.length,32);assert.equal(plan.batches[1].editions.length,18);assert.deepEqual(plan.batches.flatMap(b=>b.editions.map(e=>e.token)),Array.from({length:50},(_,i)=>1009+i));const changed=Buffer.from(raw);changed[0]^=1;await assert.rejects(validatePackage(changed),/checksum/);});
test('only exact zero-value pinned registration transaction, explicit wallet request',async()=>{
 const x=env();assert.equal(await sendBatch(x.args),HASH);const tx=x.requests.filter(r=>r.method==='eth_sendTransaction');assert.equal(tx.length,1);assert.deepEqual(tx[0].params,[{from:OWNER,to:COLLECTION,value:'0x0',data:plan.batches[0].calldata,nonce:'0xf'}]);assert.equal(journal(x.storage,plan).hash,HASH);
 await assert.rejects(sendBatch(x.args),/Previous registration unresolved/);assert.equal(x.requests.filter(r=>r.method==='eth_sendTransaction').length,1);
});
test('wrong wallet and chain blocked before any wallet write',async()=>{for(const opts of [{accounts:['0x'+'aa'.repeat(20)]},{chain:'0x1'}]){const x=env(opts);await assert.rejects(sendBatch(x.args));assert.equal(x.requests.filter(r=>r.method==='eth_sendTransaction').length,0);assert.equal(journal(x.storage,plan),null);}});
test('fresh simulation failure, stale authorization and cross-tab lock deny write',async()=>{
 for(const patch of [{fresh:async()=>{throw Error('simulation failed');}},{stillAuthorized:()=>false},{lockManager:{request:async(n,o,f)=>f(null)}}]){const x=env();await assert.rejects(sendBatch({...x.args,...patch}));assert.equal(x.requests.some(r=>r.method==='eth_sendTransaction'),false);}
});
test('wallet rejection clears journal, ambiguous failure or invalid hash never clears',async()=>{
 const rejected=env({error:{code:4001}});await assert.rejects(sendBatch(rejected.args),/rejected/);assert.equal(journal(rejected.storage,plan),null);
 for(const opts of [{error:Error('connection lost')},{hash:'invalid'}]){const x=env(opts);await assert.rejects(sendBatch(x.args),/uncertain/);assert.equal(journal(x.storage,plan).state,'awaiting-wallet');await assert.rejects(sendBatch(x.args),/unresolved/);attachHash(x.storage,plan,HASH);assert.equal(journal(x.storage,plan).hash,HASH);assert.throws(()=>attachHash(x.storage,plan,'0x'+'ef'.repeat(32)),/different/);}
});
test('no gas or approvals requested before fresh state, account recheck and journal write',async()=>{
 const x=env();const request=x.provider.request.bind(x.provider);x.provider.request=async a=>{if(a.method==='eth_sendTransaction')assert.equal(journal(x.storage,plan).state,'awaiting-wallet');return request(a);};
 await sendBatch(x.args);assert.deepEqual(x.requests.map(r=>r.method),['eth_accounts','eth_chainId','eth_accounts','eth_chainId','eth_sendTransaction']);
});
test('batch order and finality rules',()=>{assert.equal(nextBatch(['empty','empty']),1);assert.equal(nextBatch(['included','empty']),null);assert.equal(nextBatch(['included','empty'],[1]),2);assert.equal(nextBatch(['finalized','empty']),2);assert.equal(nextBatch(['finalized','included'],[1,2]),null);assert.equal(nextBatch(['finalized','finalized']),null);assert.throws(()=>nextBatch(['empty','included']));assert.throws(()=>nextBatch(['conflict','empty']));});
test('exact successful receipt is checked against transaction, receipt, block and reviewed calldata',async()=>{
 const x=env();await sendBatch(x.args);const entry=journal(x.storage,plan);
 const tx={hash:HASH,from:OWNER,to:COLLECTION,input:entry.data,value:'0x0',nonce:'0xf',blockNumber:'0x20',blockHash:BLOCK};
 const rec={transactionHash:HASH,blockNumber:'0x20',blockHash:BLOCK,status:'0x1'};
 const pair=async f=>{const [a,b]=await Promise.all([f('a'),f('b')]);assert.deepEqual(a,b);return a;};
 const rpc=async (u,m)=>m==='eth_getTransactionByHash'?tx:m==='eth_getTransactionReceipt'?rec:{hash:BLOCK};
 const ev=await receiptEvidence({pair,rpc,entry,at:'0x21',plan});assert.deepEqual(ev,{block:'0x20',blockHash:BLOCK,success:true});
 storeIncluded(x.storage,plan,{...entry,...ev});assert.equal(journal(x.storage,plan),null);assert.equal(getIncluded(x.storage,plan)[0].hash,HASH);
 await assert.rejects(receiptEvidence({pair,rpc,entry,at:'0x1f',plan}),/not included/);
 tx.input='0x2077c7c7';await assert.rejects(receiptEvidence({pair,rpc,entry,at:'0x21',plan}),/does not match/);
});
test('fee display',()=>{assert.equal(feeEth(1000000000000000n),'0.001');assert.equal(feeEth(1000000000000000000n),'1.0');});
