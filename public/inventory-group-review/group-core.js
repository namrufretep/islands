import {inspectBatchCapability} from '../inventory-wallet-check/probe.js';
export const COLLECTION='0x2121444f90756f6de90098d361294083522435a9',OWNER='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1',DIGEST='56288560148215629f314fa0765b6a82b19038b2f7a385ea17367d5f8b4a9148',LOCK='islands-group:'+DIGEST;
const pool='0x948eb460cd293ea453e945fcbb6239cea5020caf',pin='0x'+(65511134).toString(16),pinHash='0xfc0013f79fa28deb4e7c7ee4e1058f83e700e73c32c3684f046c5d91fc89d35f',pilot='0x'+(65504534).toString(16),pilotHash='0x30ebcc2967ea011963e3dcffb52384ca194fdda8f3eceb04b5950f6975770bf5';
const word=n=>BigInt(n).toString(16).padStart(64,'0'),zero=word(0),addr=a=>'0x'+a.slice(2).padStart(64,'0');
const eq=(a,b,msg)=>{if(typeof a!=='string'||a.toLowerCase()!==b.toLowerCase())throw Error('Unexpected '+msg);};
export async function buildGroupRequest(group,sha){
 if(group?.digest!==DIGEST||group.calls?.length!==32||await sha(new TextEncoder().encode(JSON.stringify(group.calls)))!==DIGEST)throw Error('Exact reviewed group digest mismatch');
 return {method:'wallet_sendCalls',params:[{version:'2.0.0',chainId:'0x2105',from:OWNER,atomicRequired:true,calls:group.calls.map(c=>Object.freeze({...c}))}]};
}
export async function checkGroup({provider,rpcs,request,sha,progress=()=>{},delay=300}){
 if(rpcs.length!==2)throw Error('Two RPCs required');
 await buildGroupRequest({digest:DIGEST,calls:request.params[0].calls},sha);
 if(!(await inspectBatchCapability(provider)).atomic)throw Error('Existing atomic wallet support required');
 const nonce=async r=>{if(BigInt(await r({method:'eth_chainId'}))!==8453n)throw Error('Wrong chain');for(const tag of ['latest','pending'])if(BigInt(await r({method:'eth_getTransactionCount',params:[OWNER,tag]}))!==18394n)throw Error('Nonce changed; reconcile first');};
 await Promise.all([provider.request.bind(provider),...rpcs].map(nonce));
 const heads=await Promise.all(rpcs.map(r=>r({method:'eth_blockNumber'})));
 const height=heads.map(BigInt).reduce((a,b)=>a<b?a:b);
 if(height<BigInt(pin))throw Error('Stale RPC');
 const block='0x'+height.toString(16);
 progress('Checking closed collection, finalized pilot and eight unused slots on two RPCs…');
 const states=await Promise.all(rpcs.map(async r=>{
  const get=(method,params)=>r({method,params});
  eq((await get('eth_getBlockByNumber',[pin,false]))?.hash,pinHash,'review snapshot');
  eq((await get('eth_getBlockByNumber',[pilot,false]))?.hash,pilotHash,'pilot block');
  const current=(await get('eth_getBlockByNumber',[block,false]))?.hash;
  if(!/^0x[0-9a-f]{64}$/i.test(current))throw Error('Missing current block');
  for(const a of [COLLECTION,pool]){
   const prior=await get('eth_getCode',[a,pin]);if(!/^0x(?:[0-9a-f]{2})+$/i.test(prior))throw Error('Missing verified code');
   eq(await get('eth_getCode',[a,block]),prior,'code');
  }
  const checks=[['8da5cb5b',addr(OWNER)],['66666aa9',addr(pool)],['59edce0d','0x'+zero],['6143fe33','0x'+zero],['0b0f7743','0x'+zero],['7788338e','0x'+zero],['6987de20'+zero,'0x'+word(2)]];
  for(let id=3;id<=10;id++)for(const [sig,expected] of [['279c806e','0x'+zero+zero],['db8d6a89','0x'+zero],['3449a852','0x'+zero],['07d2922d','0x'+zero],['6c142e97','0x'+zero+word(64)+zero]])checks.push([sig+word(id),expected]);
  for(let i=0;i<checks.length;i+=3){if(delay)await new Promise(r=>setTimeout(r,delay));await Promise.all(checks.slice(i,i+3).map(async([data,expected])=>eq(await get('eth_call',[{to:COLLECTION,data:'0x'+data},block]),expected,'closed state '+data.slice(0,8))));}
  await nonce(r);eq((await get('eth_getBlockByNumber',[block,false]))?.hash,current,'snapshot');
  return current;
 }));
 eq(states[0],states[1],'independent block agreement');
 await nonce(provider.request.bind(provider));if(!(await inspectBatchCapability(provider)).atomic)throw Error('Wallet changed');
 return true;
}
