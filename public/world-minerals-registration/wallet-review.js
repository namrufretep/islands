import {OWNER as owner,COLLECTION as collection,JOURNAL,validatePackage,digest as sha,bytes,hex,walletIdentity,journal,getIncluded,storeIncluded,attachHash,withLock,nextBatch,sendBatch,receiptEvidence,feeEth} from './wallet-guard.js';
const $=id=>document.getElementById(id);
const runtimeHash='de6dd487ee7bfe84578e8b3a387f67becde622b32dfefaead169db593053fd82';
const urls=['https://mainnet.base.org','https://base.publicnode.com'],zero='0'.repeat(64),word=n=>BigInt(n).toString(16).padStart(64,'0');
const addr=s=>'0x'+s.slice(-40).toLowerCase();
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),queues=new Map();
async function rpc(u,m,p=[]){
 if(!['eth_chainId','eth_getBlockByNumber','eth_getCode','eth_call','eth_estimateGas','eth_gasPrice','eth_getTransactionByHash','eth_getTransactionReceipt','eth_getTransactionCount','eth_getBalance'].includes(m))throw Error('Read-only RPC only');
 const task=(queues.get(u)||Promise.resolve()).catch(()=>{}).then(async()=>{for(let i=0;i<4;i++){const r=await fetch(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:m,params:p}),signal:AbortSignal.timeout(25000)});if(r.status===429&&i<3){await sleep(1000*2**i);continue;}if(!r.ok)throw Error('RPC HTTP '+r.status);const j=await r.json();if(j.error||!Object.hasOwn(j,'result'))throw Error(j.error?.message||'Missing result');return j.result;}throw Error('RPC retry limit');});
 queues.set(u,task);try{return await task;}finally{if(queues.get(u)===task)queues.delete(u);}
}
const pair=async f=>{const [a,b]=await Promise.all(urls.map(f));if(JSON.stringify(a)!==JSON.stringify(b))throw Error('Independent Base RPCs disagree; retry later.');return a;};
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

let plan,controls=[],readyAt=0,readyNumber=null,busy=false,connected=false,walletEpoch=0,provider=null;
const ttl=120000;
$('owner').textContent=owner;
const official=()=>{if(window.location.origin!=='https://islands-kappa.vercel.app')throw Error('Use official ISLANDS origin only');};
const invalidate=()=>{readyAt=0;readyNumber=null;controls.forEach(x=>x.send.disabled=true);};
const set=(el,text)=>el.textContent=text;
function getSelector(s){const h=plan.selectors[s];if(!/^[a-f0-9]{8}$/i.test(h))throw Error('Malformed ABI selector');return h}
const call=(u,s,at,args='')=>rpc(u,'eth_call',[{to:collection,data:'0x'+getSelector(s)+args},at]);
async function blockFor(tag){
 const nums=await Promise.all(urls.map(async u=>{if(BigInt(await rpc(u,'eth_chainId'))!==8453n)throw Error('Wrong chain');return BigInt((await rpc(u,'eth_getBlockByNumber',[tag,false])).number);}));
 const at=hex(nums[0]<nums[1]?nums[0]:nums[1]);
 const state=await pair(async u=>{const [block,code,o,paid,random,pending]=await Promise.all([rpc(u,'eth_getBlockByNumber',[at,false]),rpc(u,'eth_getCode',[collection,at]),call(u,'owner()',at),call(u,'keyMintEnabled()',at),call(u,'randomMintEnabled()',at),call(u,'pendingDraws()',at)]);
 if(addr(o)!==owner||await sha(bytes(code))!==runtimeHash)throw Error('Collection owner/runtime mismatch');
 return {hash:block.hash,paid:BigInt(paid)===1n,random:BigInt(random)===1n,pending:String(BigInt(pending))};});
 return {at,...state};
}
async function batchState(batch,at){
 return pair(async u=>{
  const result=[];
  for(let i=0;i<batch.editions.length;i+=12){
   const g=batch.editions.slice(i,i+12),calls=g.flatMap(e=>['editions(uint256)','editionRegion(uint256)','randomEligible(uint256)'].map(s=>'0x'+getSelector(s)+word(e.token)));
   const values=await groupedReads(u,at,calls);
   for(const [j,e] of g.entries()){const [ed,region,eligible]=values.slice(j*3,j*3+3);const expectedRegion=batch.tuple[Math.floor((i+j)/2)][1].toLowerCase();
    if(ed==='0x'+zero+zero&&region==='0x'+zero&&BigInt(eligible)===0n)result.push('empty');
    else if(ed.toLowerCase()===e.metadataHash.toLowerCase()+e.imageSha256.slice(2).toLowerCase()&&region.toLowerCase()===expectedRegion&&BigInt(eligible)===1n)result.push('registered');
    else result.push('conflict');}
  }return result;
 });
}
function render(){
 for(const b of plan.batches){
  const section=document.createElement('section'),h=document.createElement('h2'),names=document.createElement('p'),out=document.createElement('output'),send=document.createElement('button');
  set(h,'Batch '+b.number+' · '+b.islands.length+' islands / '+b.editions.length+' editions');set(names,b.names.join(' · '));set(out,'Not checked');set(send,'Register Batch '+b.number+' · '+b.editions.length+' artworks');send.disabled=true;
  send.onclick=()=>register(b.number);section.append(h,names,out,send);$('batches').append(section);controls.push({out,send,b});
 }
}
function refreshControls(){
 $('review').disabled=busy||!plan;
 $('connect').disabled=busy||!plan;
 let pending=null,valid=true;
 try{if(plan)pending=journal(localStorage,plan);}catch(e){valid=false;set($('submission'),e.message);}
 $('recover').hidden=!pending||!!pending.hash;
 $('recoverButton').disabled=busy||!pending||!!pending.hash;
 if(pending&&!busy){set($('submission'),pending.hash?'Batch '+pending.number+' submitted. Check receipt before continuing.':'Wallet request unresolved. Inspect MetaMask activity. Do not send again.');if(pending.hash)showHash(pending.hash);}
 for(const x of controls)x.send.disabled=busy||!connected||!valid||!!pending||readyNumber!==x.b.number||Date.now()-readyAt>ttl;
}
function showHash(h){$('txLink').hidden=false;$('txLink').href='https://basescan.org/tx/'+h;$('txLink').textContent='View registration transaction on BaseScan';}
function validState(f,l){
 const all=(a,s)=>a.every(v=>v===s);
 if(all(l,'registered')&&all(f,'registered'))return 'finalized';
 if(all(l,'registered')&&all(f,'empty'))return 'included';
 if(all(l,'empty')&&all(f,'empty'))return 'empty';
 return 'conflict';
}
async function snapshots(){
 const [final,latest]=await Promise.all([blockFor('finalized'),blockFor('latest')]);
 if(BigInt(latest.at)<BigInt(final.at))throw Error('Invalid chain snapshot order.');
 const states=[];
 for(const x of controls){const [f,l]=await Promise.all([batchState(x.b,final.at),batchState(x.b,latest.at)]);states.push(validState(f,l));}
 // Refuse the entire operation on a partial or conflicting batch.
 nextBatch(states);
 const closed=!latest.paid&&!latest.random&&latest.pending==='0';
 return {final,latest,states,closed};
}
async function reconcile(s){
 const pending=journal(localStorage,plan);
 if(pending){
  if(!pending.hash)throw Error('Wallet request unresolved. Paste the actual transaction hash from MetaMask activity below. Do not retry.');
  const ev=await receiptEvidence({pair,rpc,entry:pending,at:s.latest.at,plan});
  if(!ev.success){
   if(BigInt(ev.block)>BigInt(s.final.at)||s.states[pending.number-1]!=='empty')throw Error('Failed registration receipt awaiting finality or conflicting inventory. Do not retry.');
   await receiptEvidence({pair,rpc,entry:pending,at:s.final.at,plan});
   localStorage.removeItem(JOURNAL);
   throw Error('Previous transaction failed and finalized with empty slots. No registration occurred. Check live state again before deciding whether to retry.');
  }
  if(!['included','finalized'].includes(s.states[pending.number-1]))throw Error('Receipt succeeded but inventory does not match. Stop.');
  storeIncluded(localStorage,plan,{...pending,block:ev.block,blockHash:ev.blockHash});showHash(pending.hash);set($('submission'),'Batch '+pending.number+' receipt and all editions verified on both RPCs.');
 }
 // Recheck every tracked receipt not yet finalized, including across reloads.
 const included=getIncluded(localStorage,plan);
 for(const p of included){
  const at=s.states[p.number-1]==='finalized'?s.final.at:s.latest.at;
  const ev=await receiptEvidence({pair,rpc,entry:p,at,plan});
  if(!ev.success||ev.block!==p.block||ev.blockHash!==p.blockHash||!['included','finalized'].includes(s.states[p.number-1]))throw Error('Previously verified receipt or inventory changed. Stop.');
 }
 return included.map(x=>x.number);
}
async function simulate(b,checkFunds=false){
 const tx={from:owner,to:collection,data:b.calldata,value:'0x0'};
 const rows=await Promise.all(urls.map(async u=>{
  if(await rpc(u,'eth_call',[tx,'latest'])!=='0x')throw Error('Registration simulation did not pass.');
  const gas=BigInt(await rpc(u,'eth_estimateGas',[tx])),price=BigInt(await rpc(u,'eth_gasPrice'));
  if(gas<=0n||price<=0n)throw Error('Invalid gas estimate.');
  const fee=gas*price;
  if(!checkFunds)return {fee};
  const [nonce,pending,balance]=await Promise.all([rpc(u,'eth_getTransactionCount',[owner,'latest']),rpc(u,'eth_getTransactionCount',[owner,'pending']),rpc(u,'eth_getBalance',[owner,'latest'])]);
  if(BigInt(nonce)!==BigInt(pending))throw Error('Owner wallet already has a pending transaction. Wait before continuing.');
  if(BigInt(balance)<=fee)throw Error('Insufficient ETH for estimated execution gas. L1 fees are additional.');
  return {fee,nonce:BigInt(nonce)};
 }));
 if(checkFunds&&rows[0].nonce!==rows[1].nonce)throw Error('Independent RPC nonce mismatch. Wait and review again.');
 return rows;
}
async function review(){
 if(busy||!plan)return;
 busy=true;invalidate();refreshControls();set($('status'),'Checking independent Base RPCs…');controls.forEach(x=>set(x.out,'Checking…'));
 try{
  official();
  await withLock(navigator.locks,async()=>{
   const s=await snapshots();
   set($('status'),'Paid mint: '+(s.latest.paid?'OPEN':'CLOSED')+'\nRandom mint: '+(s.latest.random?'OPEN':'CLOSED')+'\nPending draws: '+s.latest.pending);
   for(const [i,x] of controls.entries())set(x.out,s.states[i]==='finalized'?'Fully registered and finalized.':s.states[i]==='included'?'Registered at latest common block; finalization pending.':'All new slots empty.');
   const included=await reconcile(s);
   if(s.states.every(x=>x==='finalized')){set($('status'),'Both batches registered and finalized. Reconcile inventory before restoring previous mint switches.');return;}
   if(!s.closed){set($('status'),$('status').textContent+'\nRegistration blocked. Close both mint switches and settle pending draws.');return;}
   const n=nextBatch(s.states,included);
   if(!n){set($('status'),$('status').textContent+'\nWait for finalization or receipt verification before continuing.');return;}
   const x=controls[n-1],fees=await simulate(x.b);
   set(x.out,'All slots empty; both read-only simulations passed. Estimated execution gas: '+fees.map(v=>feeEth(v.fee)+' ETH').join(' / ')+'. L1 fees additional. Wallet will show the actual costs. No token payment.');
   readyNumber=n;readyAt=Date.now();
   set($('status'),$('status').textContent+'\nBatch '+n+' ready. Connect the owner wallet if not connected, then press Register Batch '+n+'.');
  });
 }catch(e){invalidate();set($('status'),'Review blocked: '+e.message);}
 finally{busy=false;refreshControls();}
}
async function connect(){
 if(busy||!plan)return;
 busy=true;connected=false;refreshControls();
 try{
  official();const p=window.ethereum;if(!p?.request)throw Error('Open the official registration page in MetaMask browser.');
  await p.request({method:'eth_requestAccounts'});await walletIdentity(p);
  if(provider!==p){provider=p;for(const event of ['accountsChanged','chainChanged','disconnect'])p.on?.(event,()=>{connected=false;walletEpoch++;invalidate();set($('walletStatus'),'Wallet changed. Reconnect and review again.');refreshControls();});}
  connected=true;set($('walletStatus'),'Owner wallet connected · Base mainnet · ...10c1');
 }catch(e){set($('walletStatus'),e.message);}
 finally{busy=false;refreshControls();}
}
async function register(number){
 if(busy||!connected||readyNumber!==number||!readyAt||Date.now()-readyAt>ttl){invalidate();refreshControls();return;}
 busy=true;const epoch=walletEpoch;refreshControls();set($('submission'),'Rechecking exact batch, owner, closed mint switches and gas…');
 try{
  official();
  const h=await sendBatch({provider,storage:localStorage,lockManager:navigator.locks,plan,number,
   stillAuthorized:()=>connected&&walletEpoch===epoch&&readyNumber===number&&Date.now()-readyAt<=ttl,
   fresh:async b=>{
    const s=await snapshots(),included=await reconcile(s);
    if(!s.closed||nextBatch(s.states,included)!==number||s.states[number-1]!=='empty')throw Error('Chain state changed. Review again.');
    const a=await simulate(b,true);
    set($('submission'),'Confirm only Batch '+number+' in MetaMask. Estimated execution fee '+feeEth(a[0].fee)+' ETH plus L1 fees. Check wallet destination, fee and warning.');
    return a[0].nonce;
   }});
  showHash(h);set($('submission'),'Batch '+number+' submitted. Press Check live Base state and verify receipt. Do not send twice.');
 }catch(e){set($('submission'),e.message);}
 finally{invalidate();busy=false;refreshControls();}
}
async function recover(){
 if(busy||!plan)return;
 busy=true;refreshControls();invalidate();
 try{official();await withLock(navigator.locks,async()=>attachHash(localStorage,plan,$('hash').value.trim()));set($('submission'),'Transaction hash recorded. Check live state to verify its receipt.');}
 catch(e){set($('submission'),e.message);}
 finally{busy=false;refreshControls();}
}
async function init(){
 official();
 const raw=await fetch('./registration.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('Registration package unavailable');return r.arrayBuffer();});
 plan=await validatePackage(raw);render();
 $('review').onclick=review;$('connect').onclick=connect;$('recoverButton').onclick=recover;
 addEventListener('storage',e=>{if(e.key?.startsWith(JOURNAL)){invalidate();refreshControls();}});
 setInterval(()=>{if(readyAt&&Date.now()-readyAt>ttl){invalidate();refreshControls();}},3000);
 refreshControls();
}
$('review').disabled=true;$('connect').disabled=true;
init().catch(e=>{invalidate();set($('status'),'Package blocked: '+e.message);});
