const $=id=>document.getElementById(id);
const owner='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1',collection='0xa974c0e96393c6daf054fe0d7a9f16112eac0c8f',pool='0x0f9cc51fe4d2196be5be4268a2f9bef55c3cc3ab',key='0xb0ca1e094a1779018b194ac6151ece8d6f05db07';
const txHash='0x658f5b77c7b5281b2b84c3c97b5d0232f7e8380659fbc6646ced915e35198e8a',block=65648544n,blockHash='0x7f4f5a2e299d7913ce43a0120bb9afa45ce0997c6feb5b51a2284249daac0b94';
const packageHash='80311fc05c10faa8075dabb0604ae82bd7a34c299c18c542f7f6dadec3a0a21a',creationHash='90d7e7be5a0a1e71ecf2c834c47c6a7f1ed6f96dafa285aa5aa4284c26646391',runtimeHash='de6dd487ee7bfe84578e8b3a387f67becde622b32dfefaead169db593053fd82';
const urls=['https://mainnet.base.org','https://base.publicnode.com'],zero='0'.repeat(64),word=n=>BigInt(n).toString(16).padStart(64,'0'),hex=n=>'0x'+BigInt(n).toString(16);
const addr=s=>'0x'+s.slice(-40).toLowerCase();
const bytes=h=>{if(!/^0x(?:[a-f0-9]{2})+$/i.test(h))throw Error('Malformed hex');return Uint8Array.from(h.slice(2).match(/../g),v=>parseInt(v,16));};
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
// Serialize read-only calls per provider and respect rate limits. Wallet sends never use this retry path.
const queues=new Map(),lastCall=new Map(),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function rpc(u,m,p=[]){
 if(!['eth_chainId','eth_getBlockByNumber','eth_getTransactionByHash','eth_getTransactionReceipt','eth_getCode','eth_call','eth_estimateGas','eth_gasPrice','eth_getBalance','eth_getTransactionCount'].includes(m))throw Error('Read-only RPC');
 const task=(queues.get(u)||Promise.resolve()).catch(()=>{}).then(async()=>{
  for(let attempt=0;attempt<5;attempt++){
   const delay=350-(Date.now()-(lastCall.get(u)||0));if(delay>0)await sleep(delay);
   lastCall.set(u,Date.now());
   const r=await fetch(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:m,params:p}),signal:AbortSignal.timeout(25000)});
   if(r.status===429&&attempt<4){
    const retry=r.headers?.get?.('retry-after'),seconds=retry?Number(retry):0;
    await sleep(Math.min(15000,Math.max(1500*2**attempt,Number.isFinite(seconds)?seconds*1000:0)));
    continue;
   }
   if(!r.ok)throw Error(new URL(u).hostname+' '+m+' unavailable: HTTP '+r.status);
   const j=await r.json();if(j.error||!Object.hasOwn(j,'result'))throw Error(new URL(u).hostname+' '+m+': '+(j.error?.message||'Missing result'));return j.result;
  }
  throw Error('Read-only RPC retry limit reached');
 });
 queues.set(u,task);
 try{return await task;}finally{if(queues.get(u)===task)queues.delete(u);}
}

const call=(u,a,s,b,args='')=>rpc(u,'eth_call',[{to:a,data:'0x'+s+args},b]);
const pair=async f=>{const [a,b]=await Promise.all(urls.map(f));if(JSON.stringify(a)!==JSON.stringify(b))throw Error('Independent RPC disagreement');return a;};
// Multicall3 aggregate3((address,bool,bytes)[]): batch read-only calls at one pinned block.
// Each tuple uses allowFailure=false. Validate all return lengths and offsets.
const multicall='0xca11bde05977b3631167028862be2a173976ca11';
async function groupedReads(u,at,calldata){
 const tuples=calldata.map(h=>{const x=h.slice(2);return collection.slice(2).padStart(64,'0')+word(0)+word(96)+word(x.length/2)+x.padEnd(Math.ceil(x.length/64)*64,'0');});
 let offset=32*tuples.length;
 const offsets=tuples.map(t=>{const w=word(offset);offset+=t.length/2;return w;});
 const result=await rpc(u,'eth_call',[{to:multicall,data:'0x82ad56cb'+word(32)+word(tuples.length)+offsets.join('')+tuples.join('')},at]);
 if(!/^0x[0-9a-f]+$/i.test(result))throw Error('Malformed multicall result');
 const raw=result.slice(2),read=i=>{const x=raw.slice(i*2,i*2+64);if(x.length!==64)throw Error('Truncated multicall word');const n=Number(BigInt('0x'+x));if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid multicall offset');return n;};
 if(read(0)!==32||read(32)!==tuples.length)throw Error('Unexpected multicall result count');
 return tuples.map((_,i)=>{const start=64+read(64+i*32);if(read(start)!==1||read(start+32)!==64)throw Error('Multicall item failed');const size=read(start+64);if(![32,64].includes(size))throw Error('Unexpected inventory value size');const value=raw.slice((start+96)*2,(start+96+size)*2);if(value.length!==size*2)throw Error('Truncated multicall result');return '0x'+value;});
}
let bundle=null,checked=false,busy=false,reviewedBatch=null;
const lockKey='islands:registration:8453:'+collection;
const saved=()=>localStorage.getItem(lockKey);
const recoveredKey=lockKey+':recovered';
const includedKey=lockKey+':included';
const included=()=>{const v=JSON.parse(localStorage.getItem(includedKey)||'[]');if(!Array.isArray(v)||v.length>32||new Set(v.map(x=>x.number)).size!==v.length)throw Error('Invalid included receipt journal');return v;};
const recovered=()=>JSON.parse(localStorage.getItem(recoveredKey)||'null');
const recoverable=()=>{try{const x=JSON.parse(saved()||'null');return Number.isInteger(x?.number)&&x.number>=1&&x.number<=32&&['awaiting-wallet','submitted','verified'].includes(x.state)&&BigInt(x.nonce)>=0n;}catch{return false;}};
const official=()=>{if(window.location.origin!=='https://islands-kappa.vercel.app')throw Error('Use the official ISLANDS domain.');};
function controls(){$('check').disabled=busy;$('finality').disabled=busy||!bundle;$('file').disabled=busy;$('batch').disabled=busy||!bundle;$('simulate').disabled=busy||!bundle||!checked;$('register').disabled=busy||!reviewedBatch||!$('consent').checked||Boolean(saved());$('receipt').disabled=busy||!saved();$('recover').disabled=busy||!bundle||!recoverable()||!$('recoverConsent').checked;$('consentText').textContent=reviewedBatch?'I authorize batch '+reviewedBatch.number+' only ('+reviewedBatch.islands.length+' islands), with a permanent network fee. Choose ETH for gas in MetaMask. Independent review remains pending.':'I authorize only the reviewed batch. Choose ETH for gas in MetaMask.';$('register').textContent=reviewedBatch?'Register batch '+reviewedBatch.number+' in MetaMask':'Review and register selected batch in MetaMask';}
async function verify(tag='finalized'){if(!['finalized','latest'].includes(tag))throw Error('Invalid snapshot tag');
 const tips=await Promise.all(urls.map(async u=>{if(BigInt(await rpc(u,'eth_chainId'))!==8453n)throw Error('Wrong chain');return BigInt((await rpc(u,'eth_getBlockByNumber',[tag,false])).number);}));
 const common=tips.reduce((a,b)=>a<b?a:b);if(common<block)throw Error('Deployment not finalized yet. Finalized tip: '+common+' / '+block);
 const at=hex(common);
 const result=await pair(async u=>{
  const [tx,rc,bh,head,code]=await Promise.all([rpc(u,'eth_getTransactionByHash',[txHash]),rpc(u,'eth_getTransactionReceipt',[txHash]),rpc(u,'eth_getBlockByNumber',[hex(block),false]),rpc(u,'eth_getBlockByNumber',[at,false]),rpc(u,'eth_getCode',[collection,at])]);
  if(!tx||!rc||tx.hash.toLowerCase()!==txHash||rc.transactionHash.toLowerCase()!==txHash||tx.from.toLowerCase()!==owner||tx.to!==null||BigInt(tx.nonce)!==18394n||BigInt(tx.value)!==0n||await sha(bytes(tx.input))!==creationHash||BigInt(rc.status)!==1n||rc.contractAddress.toLowerCase()!==collection||BigInt(rc.blockNumber)!==block||rc.blockHash!==blockHash||bh.hash!==blockHash||await sha(bytes(code))!==runtimeHash)throw Error('Deployment identity mismatch');
  const v=await Promise.all([call(u,collection,'8da5cb5b',at),call(u,collection,'2dc387b3',at),call(u,collection,'66666aa9',at),call(u,pool,'7de1e536',at),call(u,pool,'02d05d3f',at),...['59edce0d','6143fe33','7788338e','0b0f7743'].map(s=>call(u,collection,s,at)),call(u,collection,'6987de20',at,zero)]);
  if(addr(v[0])!==owner||addr(v[1])!==key||addr(v[2])!==pool||addr(v[3])!==collection||addr(v[4])!==owner||v.slice(5,9).some(x=>BigInt(x)!==0n))throw Error('Owner, pool, or closed state mismatch');
  const n=Number(BigInt(v[9]));if(!Number.isSafeInteger(n)||n<0||n>1008||n%2)throw Error('Unexpected shared inventory');
  return {n,blockHash:head.hash};
 });
 if(tag==='finalized'){$('count').textContent=result.n+' / 1,008 finalized editions · '+result.n/2+' / 504 island-equivalents';$('progress').value=result.n;}
 return {at,hash:result.blockHash,n:result.n};
}
$('check').onclick=async()=>{if(busy)return;busy=true;checked=false;controls();$('status').textContent='Checking both Base RPCs…';try{await verify();checked=true;$('status').textContent='Finalized deployment verified. Mint flags closed. Shared inventory count checked; individual batches must be reviewed separately.';}catch(e){$('status').textContent=e.message;}finally{busy=false;controls();}};
$('file').onchange=async()=>{bundle=null;reviewedBatch=null;controls();try{const f=$('file').files[0];if(!f||f.size>300000)throw Error('Select the original registration JSON or its unchanged TXT copy');const raw=await f.arrayBuffer();if(await sha(raw)!==packageHash)throw Error('Registration package digest mismatch');const data=JSON.parse(new TextDecoder().decode(raw));if(data.sourceCommit!=='239f013df8499a03fdfc32f6370aee867062363b'||data.chainId!==8453||data.collection!==null||data.batches.length!==32)throw Error('Unexpected package');const seen=new Set();for(const [i,b] of data.batches.entries()){const raw=b.calldata.slice(10),n=b.islands.length;if(b.number!==i+1||!b.calldata.startsWith('0x2077c7c7')||await sha(bytes(b.calldata))!==b.sha256||n<1||n>16||raw.length!==128+256*n||BigInt('0x'+raw.slice(0,64))!==32n||BigInt('0x'+raw.slice(64,128))!==BigInt(n))throw Error('Invalid batch');for(let j=0;j<n;j++){const row=raw.slice(128+j*256,128+(j+1)*256),id=b.islands[j];if(!Number.isSafeInteger(id)||id<1||seen.has(id)||BigInt('0x'+row.slice(0,64))!==BigInt(id)||[64,128,192].some(k=>row.slice(k,k+64)===zero))throw Error('Invalid island');seen.add(id);}}if(seen.size!==504)throw Error('Incomplete package');bundle=data;$('batch').replaceChildren(...data.batches.map(b=>{const o=document.createElement('option');o.value=b.number;o.textContent='Batch '+b.number+' · '+b.islands.length+' islands';return o;}));$('packageStatus').textContent='Exact package verified: 32 batches, 504 distinct islands.';}catch(e){$('packageStatus').textContent=e.message;}finally{controls();}};
$('simulate').onclick=async()=>{if(busy||!bundle||!checked)return;reviewedBatch=null;$('consent').checked=false;busy=true;controls();$('batchStatus').textContent='Checking selected batch…';try{official();await navigator.locks.request(lockKey,{ifAvailable:true},async lock=>{if(!lock)throw Error('Registration busy');const {finalized,latest}=await snapshots();const {at}=latest;let b=bundle.batches[Number($('batch').value)-1];let {expected,states}=await batchStates(b,at);while(states.every(s=>s==='registered')){const complete=b.number;const finalState=await batchStates(b,finalized.at);if(!finalState.states.every(v=>v==='registered')&&!included().some(v=>v.number===complete))throw Error('Untracked included batch. Wait for finality or reconcile its receipt.');if(saved()){$('batchStatus').textContent='Batch '+complete+' already registered at checked chain head. Reconcile previous registration below before continuing.';return;}if(complete===32){$('batchStatus').textContent='Batch 32 already registered at checked chain head. No transaction sent.';return;}b=bundle.batches[complete];$('batch').value=String(b.number);({expected,states}=await batchStates(b,at));$('batchStatus').textContent='Skipped registered batch '+complete+'. Checking batch '+b.number+'…';}if(states.some(s=>s!=='empty'))throw Error('Partial or conflicting registration; stop.');const tx={from:owner,to:collection,data:b.calldata,value:'0x0'};const estimates=await Promise.all(urls.map(async u=>{if(await rpc(u,'eth_call',[tx,'latest'])!=='0x')throw Error('Unexpected simulation result');const gas=BigInt(await rpc(u,'eth_estimateGas',[tx])),price=BigInt(await rpc(u,'eth_gasPrice'));return gas*price;}));reviewedBatch=b;$('batchStatus').textContent='Batch '+b.number+' · '+b.islands.length+' islands / '+expected.length+' editions · all slots empty · both simulations passed. Execution fee (wei): '+estimates.map(String).join(' / ')+'; L1 fees additional. No transaction sent.';});}catch(e){$('batchStatus').textContent=e.message;checked=false;}finally{busy=false;controls();}};
$('batch').onchange=()=>{reviewedBatch=null;$('consent').checked=false;controls();};
$('consent').onchange=controls;
function timeoutRead(provider,method){let timer;return Promise.race([Promise.resolve().then(()=>provider.request({method})),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(method+' timed out. Check wallet.')),10000);})]).finally(()=>clearTimeout(timer));}
async function wallet(provider){if(!provider?.request)throw Error('Open in MetaMask browser');const [a,c]=await Promise.all([timeoutRead(provider,'eth_accounts'),timeoutRead(provider,'eth_chainId')]);if(a?.[0]?.toLowerCase()!==owner||BigInt(c)!==8453n)throw Error('Connect administrator wallet on Base first.');}
async function batchStates(b,at){const data=b.calldata.slice(10);const expected=b.islands.flatMap((id,i)=>{const row=data.slice(128+i*256,128+(i+1)*256);return [0,1].map(s=>({id:BigInt(id)*2n-1n+BigInt(s),region:'0x'+row.slice(64,128),image:row.slice(128+s*64,192+s*64)}));});const states=await pair(async u=>{const result=[];for(let i=0;i<expected.length;i+=16){const chunk=expected.slice(i,i+16),reads=chunk.flatMap(e=>['279c806e','db8d6a89','3449a852'].map(sig=>'0x'+sig+word(e.id)));const values=await groupedReads(u,at,reads);for(const [j,e] of chunk.entries()){const [ed,region,eligible]=values.slice(j*3,j*3+3);if(!/^0x[0-9a-f]{128}$/i.test(ed))throw Error('Malformed edition result');if(ed.slice(2)===zero+zero&&region==='0x'+zero&&BigInt(eligible)===0n)result.push('empty');else if(ed.slice(2,66)!==zero&&ed.slice(66).toLowerCase()===e.image&&region.toLowerCase()===e.region&&BigInt(eligible)===1n)result.push('registered');else result.push('conflict');}}return result;});return {expected,states};}
async function freshBatch(b){
 const {latest}=await snapshots();const {states}=await batchStates(b,latest.at);if(!states.every(v=>v==='empty'))throw Error('Batch no longer empty at checked chain head.');
 const tx={from:owner,to:collection,data:b.calldata,value:'0x0'};
 const rows=await Promise.all(urls.map(async u=>{
  const [o,flags,nonce,pending,balance,gas,price]=await Promise.all([call(u,collection,'8da5cb5b','latest'),Promise.all(['59edce0d','6143fe33','7788338e','0b0f7743'].map(s=>call(u,collection,s,'latest'))),rpc(u,'eth_getTransactionCount',[owner,'latest']),rpc(u,'eth_getTransactionCount',[owner,'pending']),rpc(u,'eth_getBalance',[owner,'latest']),rpc(u,'eth_estimateGas',[tx]),rpc(u,'eth_gasPrice')]);
  if(addr(o)!==owner||flags.some(x=>BigInt(x)!==0n)||BigInt(nonce)!==BigInt(pending))throw Error('Owner, closed state or pending transaction changed.');
  if(await rpc(u,'eth_call',[tx,'latest'])!=='0x')throw Error('Simulation did not pass');
  if(BigInt(balance)<=BigInt(gas)*BigInt(price))throw Error('Insufficient execution fee balance');
  return {nonce:BigInt(nonce).toString()};
 }));
 if(rows[0].nonce!==rows[1].nonce)throw Error('Nonce disagreement');
 const prior=recovered();if(prior&&(prior.number!==b.number||prior.data!==b.calldata||BigInt(prior.nonce)!==BigInt(rows[0].nonce)))throw Error('Recovered nonce changed. Stop and reconcile wallet activity.');
 return {...tx,nonce:hex(rows[0].nonce)};
}
$('register').onclick=async()=>{
 if(busy||!reviewedBatch||!$('consent').checked||saved())return;
 const b=reviewedBatch;busy=true;controls();
 try{
  official();if(!navigator.locks?.request)throw Error('Safe browser locking unavailable. Do not bypass.');
  await navigator.locks.request(lockKey,{ifAvailable:true},async lock=>{
   if(!lock||saved())throw Error('Previous registration unresolved.');
   const p=window.ethereum;await wallet(p);const tx=await freshBatch(b);await wallet(p);
   if(!$('consent').checked||saved())throw Error('Consent or lock changed');
   localStorage.setItem(lockKey,JSON.stringify({number:b.number,nonce:tx.nonce,data:b.calldata,state:'awaiting-wallet'}));
   let hash;try{hash=await p.request({method:'eth_sendTransaction',params:[tx]});}catch(e){if(e?.code===4001){localStorage.removeItem(lockKey);throw Error('Rejected in wallet. No new request sent.');}throw Error('Submission uncertain. Check MetaMask history. Do not retry.');}
   if(!/^0x[0-9a-f]{64}$/i.test(hash))throw Error('Submission uncertain. Do not retry.');
   localStorage.setItem(lockKey,JSON.stringify({number:b.number,nonce:tx.nonce,data:b.calldata,hash,state:'submitted'}));
   $('sendStatus').textContent='Submitted batch '+b.number+': '+hash+'. Verify receipt. Do not send twice.';
  });
 }catch(e){$('sendStatus').textContent=e.message;}finally{busy=false;reviewedBatch=null;$('consent').checked=false;controls();}
};

async function receiptEvidence(x,at){
 if(!bundle||!Number.isInteger(x.number)||bundle.batches[x.number-1]?.calldata!==x.data||!/^0x[0-9a-f]{64}$/i.test(x.hash))throw Error('Invalid recorded receipt identity');
 return pair(async u=>{
  const [t,r]=await Promise.all([rpc(u,'eth_getTransactionByHash',[x.hash]),rpc(u,'eth_getTransactionReceipt',[x.hash])]);
  if(!t||!r||BigInt(at)<BigInt(r.blockNumber))throw Error('Receipt not included in both checked chain heads yet');
  if(t.hash.toLowerCase()!==x.hash.toLowerCase()||r.transactionHash.toLowerCase()!==x.hash.toLowerCase()||t.from.toLowerCase()!==owner||t.to?.toLowerCase()!==collection||BigInt(t.value)!==0n||BigInt(t.nonce)!==BigInt(x.nonce)||t.input.toLowerCase()!==x.data.toLowerCase()||BigInt(r.status)!==1n||t.blockHash!==r.blockHash||BigInt(t.blockNumber)!==BigInt(r.blockNumber))throw Error('Unexpected or failed registration receipt; stop.');
  if((await rpc(u,'eth_getBlockByNumber',[r.blockNumber,false])).hash!==r.blockHash)throw Error('Receipt block mismatch or reorg; stop.');
  return {block:r.blockNumber,blockHash:r.blockHash};
 });
}
async function reconcileIncluded(finalized,latest){
 const journal=included(),remaining=[];
 for(const x of journal){
  const ev=await receiptEvidence(x,latest.at);
  if(ev.block!==x.block||ev.blockHash!==x.blockHash)throw Error('Previously included receipt changed; stop and reconcile reorg.');
  const b=bundle.batches[x.number-1],isFinal=BigInt(ev.block)<=BigInt(finalized.at);
  const {states}=await batchStates(b,isFinal?finalized.at:latest.at);
  if(!states.every(v=>v==='registered'))throw Error('Previously included inventory changed; stop.');
  if(isFinal){localStorage.setItem(lockKey+':completed:'+x.number,JSON.stringify({...x,state:'verified',at:finalized.at,method:'receipt-and-state'}));}
  else remaining.push(x);
 }
 if(journal.length)localStorage.setItem(includedKey,JSON.stringify(remaining));
 $('finalityStatus').textContent=latest.n+' included / '+finalized.n+' finalized editions. '+(remaining.length?'Awaiting finality: batches '+remaining.map(x=>x.number).join(', ')+'.':'No outstanding tracked receipts.')+' Public minting remains closed.';
 return remaining;
}
async function snapshots(){
 const finalized=await verify(),latest=await verify('latest');
 if(BigInt(latest.at)<BigInt(finalized.at))throw Error('Chain snapshot order invalid');
 await reconcileIncluded(finalized,latest);
 return {finalized,latest};
}
$('finality').onclick=async()=>{if(busy||!bundle)return;busy=true;reviewedBatch=null;$('consent').checked=false;controls();try{official();await navigator.locks.request(lockKey,{ifAvailable:true},async lock=>{if(!lock)throw Error('Registration busy');await snapshots();checked=true;});}catch(e){checked=false;$('finalityStatus').textContent=e.message;}finally{busy=false;controls();}};
$('receipt').onclick=async()=>{
 if(busy)return;busy=true;controls();
 try{
  const x=JSON.parse(saved()||'null');if(!x?.hash)throw Error('No recorded hash. Use Reconcile previous registration after checking wallet history. Do not retry.');if(!bundle||bundle.batches[x.number-1]?.calldata!==x.data)throw Error('Load exact registration package first.');
  official();await navigator.locks.request(lockKey,{ifAvailable:true},async lock=>{
   if(!lock||JSON.stringify(x)!==saved())throw Error('Registration lock changed.');
   const {finalized,latest}=await snapshots();
   const result=await receiptEvidence(x,latest.at),isFinal=BigInt(result.block)<=BigInt(finalized.at);
   const b=bundle.batches[x.number-1],{states}=await batchStates(b,isFinal?finalized.at:latest.at);
   if(!states.every(v=>v==='registered'))throw Error('Receipt included but batch state does not match; stop.');
   if(isFinal){archiveCompleted(x,{...result,at:finalized.at,method:'receipt-and-state'});return;}
   const prior=included();if(prior.some(v=>v.number===x.number))throw Error('Duplicate included journal entry');
   localStorage.setItem(includedKey,JSON.stringify([...prior,{...x,...result,state:'included'}]));
   localStorage.removeItem(recoveredKey);localStorage.removeItem(lockKey);
   reviewedBatch=null;$('consent').checked=false;checked=true;
   if(x.number<32)$('batch').value=String(x.number+1);
   $('sendStatus').textContent='Batch '+x.number+' successfully included on both Base RPCs; finality pending. '+(x.number<32?'Review batch '+(x.number+1)+' next.':'Last batch reached; check finality.')+' No new transaction sent.';
   $('finalityStatus').textContent=latest.n+' included / '+finalized.n+' finalized editions. Awaiting finality: batches '+[...prior.map(v=>v.number),x.number].join(', ')+'.';
  });
 }catch(e){checked=false;$('sendStatus').textContent=e.message;}finally{busy=false;controls();}
};

function archiveCompleted(x,evidence){
 localStorage.setItem(lockKey+':completed:'+x.number,JSON.stringify({...x,...evidence,state:'verified'}));
 localStorage.removeItem(recoveredKey);
 localStorage.removeItem(lockKey);
 reviewedBatch=null;$('consent').checked=false;checked=true;
 if(x.number<32)$('batch').value=String(x.number+1);
 $('sendStatus').textContent='Batch '+x.number+' verified on finalized Base state. '+(x.number<32?'Review batch '+(x.number+1)+' next.':'Last batch reached; check total inventory.')+' No new transaction sent.';
}
$('recoverConsent').onchange=controls;
$('recover').onclick=async()=>{
 if(busy||!bundle||!recoverable()||!$('recoverConsent').checked)return;
 busy=true;reviewedBatch=null;$('consent').checked=false;controls();
 $('recoverStatus').textContent='Checking original request, finality, wallet and all edition slots…';
 try{
  official();if(!navigator.locks?.request)throw Error('Safe browser locking unavailable.');
  await navigator.locks.request(lockKey,{ifAvailable:true},async lock=>{
   if(!lock||!recoverable())throw Error('Original request is not recoverable.');
   const old=saved(),x=JSON.parse(old),b=bundle.batches[x.number-1];
   if(!b||x.data!==b.calldata)throw Error('Original calldata does not match exact package.');
   await wallet(window.ethereum);
   const {at}=await verify();
   const {states}=await batchStates(b,at);
   if(states.length!==b.islands.length*2)throw Error('Unexpected edition count.');
   if(states.every(s=>s==='registered')){
    const counts=await pair(async u=>Promise.all(['latest','pending','finalized'].map(tag=>rpc(u,'eth_getTransactionCount',[owner,tag]))));
    if(counts.some(n=>BigInt(n)!==BigInt(counts[0])))throw Error('Wallet nonce unsettled. Stop.');
    await wallet(window.ethereum);
    if(saved()!==old||!$('recoverConsent').checked)throw Error('Recovery consent or lock changed.');
    archiveCompleted(x,{at,method:'finalized-state-only'});
    $('recoverStatus').textContent='Batch '+b.number+' already registered and verified on both RPCs. Original wallet hash not required for inventory reconciliation. No transaction sent.';return;
   }
   if(x.hash||x.state!=='awaiting-wallet'||states.some(s=>s!=='empty'))throw Error('Known hash or conflicting batch state; stop.');
   const tx=await freshBatch(b);
   if(BigInt(tx.nonce)!==BigInt(x.nonce))throw Error('Nonce changed. Stop.');
   const counts=await pair(async u=>Promise.all(['latest','pending','finalized'].map(tag=>rpc(u,'eth_getTransactionCount',[owner,tag]))));
   if(counts.some(n=>BigInt(n)!==BigInt(x.nonce)))throw Error('Original nonce is no longer unused. Stop.');
   await wallet(window.ethereum);
   if(saved()!==old||!$('recoverConsent').checked)throw Error('Recovery consent or lock changed.');
   localStorage.setItem(recoveredKey,JSON.stringify({...x,state:'recovered',recoveredAt:new Date().toISOString()}));
   localStorage.removeItem(lockKey);
   checked=true;
   $('recoverStatus').textContent='Recovery complete. No transaction sent. Review the same batch again. A new request must use the original nonce. Stop on any wallet security warning.';
  });
 }catch(e){$('recoverStatus').textContent=e.message;}finally{busy=false;$('recoverConsent').checked=false;controls();}
};

controls();
