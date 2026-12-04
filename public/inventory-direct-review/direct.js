import {OWNER,COLLECTION,DIGEST,buildGroupRequest,checkGroup} from '../inventory-group-review/group-core.js';
export const LOCK='islands-direct:'+DIGEST,IMPLEMENTATION='0x63c0c19a282a1b52b07dd5a65b58948a07dae32b';
const word=n=>BigInt(n).toString(16).padStart(64,'0'),mode='01'+'00'.repeat(31),delegation='0xef0100'+IMPLEMENTATION.slice(2);
const pin='0x'+(65517262).toString(16),pinHash='0x24833cc59f0ed58d27ff0b6ec8cb2773b1791efc2c82964fa498d8a9df18d37d';
const equal=(a,b,label)=>{if(typeof a!=='string'||a.toLowerCase()!==b.toLowerCase())throw Error('Unexpected '+label);};
export function encodeExecution(calls){
 if(!Array.isArray(calls)||calls.length!==32||calls.some(c=>c.to!==COLLECTION||c.value!=='0x0'||!/^0x(?:[0-9a-f]{2})+$/i.test(c.data)))throw Error('Unexpected calls');
 const tuples=calls.map(c=>{const d=c.data.slice(2);return COLLECTION.slice(2).padStart(64,'0')+word(0)+word(96)+word(d.length/2)+d.padEnd(Math.ceil(d.length/64)*64,'0');});
 let offset=32*calls.length;const offsets=tuples.map(t=>{const w=word(offset);offset+=t.length/2;return w;}).join('');
 const body=word(32)+word(calls.length)+offsets+tuples.join('');
 return '0xe9ae5c53'+mode+word(64)+word(body.length/2)+body.padEnd(Math.ceil(body.length/64)*64,'0');
}
export async function reviewedTransaction(group,sha){
 const request=await buildGroupRequest(group,sha);
 return {request,tx:Object.freeze({from:OWNER,to:OWNER,value:'0x0',data:encodeExecution(request.params[0].calls)})};
}
export async function verifyDirect({provider,rpcs,group,sha,progress,delay}){
 const {request,tx}=await reviewedTransaction(group,sha);
 await checkGroup({provider,rpcs,request,sha,progress,delay});
 progress?.('Checking existing delegation and simulating exact self-execution on both RPCs…');
 const results=await Promise.all(rpcs.map(async r=>{
 const get=(method,params)=>r({method,params});
 equal((await get('eth_getBlockByNumber',[pin,false]))?.hash,pinHash,'compatibility snapshot');
 equal(await get('eth_getCode',[OWNER,pin]),delegation,'original delegation');
 equal(await get('eth_getCode',[OWNER,'latest']),delegation,'current delegation');
 const old=await get('eth_getCode',[IMPLEMENTATION,pin]);if(!/^0x(?:[0-9a-f]{2})+$/i.test(old))throw Error('Missing reviewed implementation');
 equal(await get('eth_getCode',[IMPLEMENTATION,'latest']),old,'implementation');
 const result=await get('eth_call',[tx,'latest']);if(typeof result!=='string'||!/^0x[0-9a-f]*$/i.test(result))throw Error('Missing simulation response');
 const gas=BigInt(await get('eth_estimateGas',[tx]));
 if(gas<=0n||gas>4000000n)throw Error('Gas outside reviewed four-island range');
 const balance=BigInt(await get('eth_getBalance',[OWNER,'latest'])),price=BigInt(await get('eth_gasPrice',[]));
 if(balance<gas*price*2n)throw Error('Insufficient ETH safety margin');
 for(const tag of ['latest','pending'])if(BigInt(await get('eth_getTransactionCount',[OWNER,tag]))!==18394n)throw Error('Nonce changed');
 return {gas:gas.toString(),price:price.toString(),balance:balance.toString()};
 }));
 if(results[0].gas!==results[1].gas)throw Error('RPC gas estimates disagree');
 if(BigInt(await provider.request({method:'eth_chainId'}))!==8453n||(await provider.request({method:'eth_accounts'}))?.[0]?.toLowerCase()!==OWNER)throw Error('Wallet changed');
 for(const tag of ['latest','pending'])if(BigInt(await provider.request({method:'eth_getTransactionCount',params:[OWNER,tag]}))!==18394n)throw Error('Wallet nonce changed');
 return {tx,results};
}
export async function requestDirect({provider,rpcs,group,sha,progress,storage,confirmed,unchanged=()=>true,delay}){
 if(confirmed!==true||storage.getItem(LOCK))throw Error('Explicit approval required; never repeat an uncertain transaction');
 const {tx}=await verifyDirect({provider,rpcs,group,sha,progress,delay});
 if(!unchanged()||storage.getItem(LOCK))throw Error('Wallet or previous attempt changed');
 storage.setItem(LOCK,JSON.stringify({status:'request_pending',nonce:18394}));
 try{
 const hash=await provider.request({method:'eth_sendTransaction',params:[tx]});
 if(typeof hash!=='string'||!/^0x[0-9a-f]{64}$/i.test(hash))throw Error('Unknown response; reconcile wallet history, do not retry');
 storage.setItem(LOCK,JSON.stringify({status:'submitted',hash}));
 return hash;
 }catch(e){if(Number(e?.code)===4001)storage.removeItem(LOCK);throw e;}
}
