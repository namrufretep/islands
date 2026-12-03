import {COLLECTION,DIGEST} from './pilot.js';
import {OWNER,buildPilotRequest,inspectPilotBatchStatus} from './batch-review.js';
import {inspectBatchCapability} from '../inventory-wallet-check/probe.js';
export const LOCK='islands-pilot:'+DIGEST;
const nonce=18393n,zero='0'.repeat(64),word=n=>BigInt(n).toString(16).padStart(64,'0'),region='7b127d6d3d8955d0bfc30e8388b79db78a88bc9be67bb8179df7bf081a756137';
const pool='0x948eb460cd293ea453e945fcbb6239cea5020caf',pin='0x'+(65490451).toString(16),pinHash='0xbdddffefaff267ab2dbec2835171bae25a6d1f48070f81deba1cf673cdeeb742';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const expect=(a,b,name)=>{if(typeof a!=='string'||a.toLowerCase()!==b.toLowerCase())throw Error('Unexpected '+name);};
const addr=a=>'0x'+a.slice(2).padStart(64,'0');
export async function freshPilotCheck({provider,rpcs,sha,progress=()=>{},delay=400}){
 if(rpcs.length!==2)throw Error('Two RPCs required.');
 const payload=await buildPilotRequest(sha);
 progress('Checking existing atomic wallet support…');
 if(!(await inspectBatchCapability(provider)).atomic)throw Error('Existing atomic support required. No upgrade allowed.');
 const checkNonce=async request=>{
  if(BigInt(await request({method:'eth_chainId'}))!==8453n)throw Error('Wrong chain');
  for(const tag of ['latest','pending'])if(BigInt(await request({method:'eth_getTransactionCount',params:[OWNER,tag]}))!==nonce)throw Error('Nonce changed. Reconcile before continuing.');
 };
 await Promise.all([provider.request.bind(provider),...rpcs].map(checkNonce));
 const heads=await Promise.all(rpcs.map(r=>r({method:'eth_blockNumber'})));
 const height=heads.map(BigInt).reduce((a,b)=>a<b?a:b);
 if(height<BigInt(pin))throw Error('RPC head too old');
 const block='0x'+height.toString(16);
 progress('Checking the verified collection and both unregistered editions on two RPCs…');
 const observations=await Promise.all(rpcs.map(async r=>{
  const get=(method,params)=>r({method,params});
  const reference=await get('eth_getBlockByNumber',[pin,false]);expect(reference?.hash,pinHash,'verified snapshot');
  const current=await get('eth_getBlockByNumber',[block,false]);
  if(!/^0x[0-9a-f]{64}$/i.test(current?.hash))throw Error('Missing current block hash');
  const codes=[];
  for(const address of [COLLECTION,pool]){
   const prior=await get('eth_getCode',[address,pin]),actual=await get('eth_getCode',[address,block]);
   if(!/^0x(?:[0-9a-f]{2})+$/i.test(prior))throw Error('No verified code');
   expect(actual,prior,'contract bytecode');codes.push(actual.toLowerCase());
  }
  const read=async(data,expected,label)=>{if(delay)await pause(delay);expect(await get('eth_call',[{to:COLLECTION,data:'0x'+data},block]),expected,label);};
  for(const [selector,expected,label] of [['8da5cb5b',addr(OWNER),'owner'],['66666aa9',addr(pool),'reward pool'],['59edce0d','0x'+zero,'key mint flag'],['6143fe33','0x'+zero,'random mint flag'],['0b0f7743','0x'+zero,'issued count'],['7788338e','0x'+zero,'pending draws'],['6987de20'+zero,'0x'+zero,'global pool'],['6987de20'+region,'0x'+zero,'regional pool']])await read(selector,expected,label);
  for(const id of [1,2])for(const [selector,expected,label] of [['279c806e','0x'+zero+zero,'edition'],['db8d6a89','0x'+zero,'region'],['3449a852','0x'+zero,'eligibility'],['07d2922d','0x'+zero,'reservation'],['6c142e97','0x'+zero+word(64)+zero,'mint offer']])await read(selector+word(id),expected,label+' '+id);
  await checkNonce(r);expect((await get('eth_getBlockByNumber',[block,false]))?.hash,current.hash,'current snapshot');
  return {hash:current.hash,codes};
 }));
 if(JSON.stringify(observations[0])!==JSON.stringify(observations[1]))throw Error('Independent RPC disagreement.');
 await checkNonce(provider.request.bind(provider));
 if(!(await inspectBatchCapability(provider)).atomic)throw Error('Wallet capability changed');
 return payload;
}
export async function requestPilot({provider,rpcs,sha,storage,confirmed,progress,delay}){
 if(confirmed!==true)throw Error('Explicit confirmation required');
 if(storage.getItem(LOCK))throw Error('Previous attempt recorded. Reconcile wallet history; do not retry.');
 const request=await freshPilotCheck({provider,rpcs,sha,progress,delay});
 if(storage.getItem(LOCK))throw Error('Previous attempt recorded.');
 const id='0x'+DIGEST;
 // A stable unique EIP-5792 identifier also guards duplicate requests at the wallet.
 storage.setItem(LOCK,JSON.stringify({status:'request_pending',id}));
 progress?.('Review exactly eight calls in MetaMask. Reject upgrades, warnings, transfers or unexpected fees.');
 try{
  const result=await provider.request({method:request.method,params:[{...request.params[0],id}]});
  if(result?.id!==id)throw Error('Unexpected batch response. Do not retry; reconcile wallet history.');
  storage.setItem(LOCK,JSON.stringify({status:'submitted',id}));
  return id;
 }catch(e){if(Number(e?.code)===4001)storage.removeItem(LOCK);throw e;}
}
export async function readPilotStatus(provider,storage){
 const record=JSON.parse(storage.getItem(LOCK)||'null');
 if(!record?.id)throw Error('No batch attempt recorded in this browser.');
 const r=await provider.request({method:'wallet_getCallsStatus',params:[record.id]});
 if(r?.id!==record.id)throw Error('Unexpected batch status ID');
 return inspectPilotBatchStatus(r);
}
