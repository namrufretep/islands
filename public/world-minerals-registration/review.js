const $=id=>document.getElementById(id);
const owner='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1',collection='0xa974c0e96393c6daf054fe0d7a9f16112eac0c8f';
const runtimeHash='de6dd487ee7bfe84578e8b3a387f67becde622b32dfefaead169db593053fd82';
const urls=['https://mainnet.base.org','https://base.publicnode.com'],zero='0'.repeat(64),word=n=>BigInt(n).toString(16).padStart(64,'0'),hex=n=>'0x'+BigInt(n).toString(16);
const addr=s=>'0x'+s.slice(-40).toLowerCase();
const bytes=h=>{if(!/^0x(?:[a-f0-9]{2})+$/i.test(h))throw Error('Malformed hex');return Uint8Array.from(h.slice(2).match(/../g),v=>parseInt(v,16));};
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),queues=new Map();
async function rpc(u,m,p=[]){
 if(!['eth_chainId','eth_getBlockByNumber','eth_getCode','eth_call','eth_estimateGas','eth_gasPrice'].includes(m))throw Error('Read-only RPC only');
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

let plan,controls=[],readyAt=0;
$('owner').textContent=owner;
const lock=()=>{readyAt=0;controls.forEach(x=>x.copy.disabled=true)};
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
 for(const b of plan.batches){const section=document.createElement('section'),h=document.createElement('h2'),names=document.createElement('p'),out=document.createElement('output'),copy=document.createElement('button'),ta=document.createElement('textarea');
 set(h,'Batch '+b.number+' · '+b.islands.length+' islands / '+b.editions.length+' editions');set(names,b.names.join(' · '));set(out,'Not checked');set(copy,'Copy tuple for registerIslandBatch');copy.disabled=true;ta.readOnly=true;ta.rows=3;ta.value=JSON.stringify(b.tuple);ta.hidden=true;
 copy.onclick=async()=>{if(!readyAt||Date.now()-readyAt>120000){lock();set(out,'Review expired. Check again.');return;}try{await navigator.clipboard.writeText(ta.value);set(out,'Copied exact tuple. Recheck and simulate in BaseScan before submitting.');}catch{ta.hidden=false;ta.focus();ta.select();set(out,'Select and copy the displayed exact tuple.');}};
 section.append(h,names,out,copy,ta);$('batches').append(section);controls.push({out,copy,ta,b});
 }
}
async function init(){
 if(window.location.origin!=='https://islands-kappa.vercel.app')throw Error('Use official ISLANDS origin only');
 plan=await fetch('./registration.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('Registration package unavailable');return r.json()});
 if(plan.chainId!==8453||plan.owner!==owner||plan.collection!==collection||plan.status!=='unsigned_review_only'||plan.batches.length!==2)throw Error('Package identity mismatch');
 let ids=[];
 for(const b of plan.batches){
  let raw='0x2077c7c7'+word(32)+word(b.tuple.length);
  if(b.tuple.length!==b.islands.length||b.tuple.length<1||b.tuple.length>16||b.editions.length!==b.tuple.length*2)throw Error('Invalid batch size');
  for(let i=0;i<b.tuple.length;i++){const [id,r,n,s]=b.tuple[i];if(id!==b.islands[i]||!Number.isSafeInteger(id)||![r,n,s].every(x=>/^0x[0-9a-f]{64}$/i.test(x)&&x!=='0x'+zero))throw Error('Invalid tuple');ids.push(id);raw+=word(id)+r.slice(2)+n.slice(2)+s.slice(2);
   for(const [j,img] of [n,s].entries()){const e=b.editions[i*2+j];if(e.token!==id*2-1+j||e.imageSha256!==img||!/^0x[0-9a-f]{64}$/i.test(e.metadataHash))throw Error('Invalid edition identity');}
  }
  if(raw.toLowerCase()!==b.calldata.toLowerCase()||await sha(bytes(raw))!==b.calldataSha256)throw Error('Calldata digest mismatch');
 }
 if(JSON.stringify(ids)!==JSON.stringify(Array.from({length:25},(_,i)=>505+i)))throw Error('Incorrect island IDs');
 render();$('review').onclick=review;
}
async function review(){
 lock();$('review').disabled=true;set($('status'),'Checking independent Base RPCs…');
 try{
  const [final,latest]=await Promise.all([blockFor('finalized'),blockFor('latest')]);
  const closed=!latest.paid&&!latest.random&&latest.pending==='0';
  set($('status'),'Paid mint: '+(latest.paid?'OPEN':'CLOSED')+'\nRandom mint: '+(latest.random?'OPEN':'CLOSED')+'\nPending draws: '+latest.pending+'\n'+(closed?'Closed-state review; simulation required.':'Registration blocked. Close both mint switches and settle pending requests.'));
  let allFinal=true;
  for(const x of controls){
   const f=await batchState(x.b,final.at),l=await batchState(x.b,latest.at);
   if(l.every(s=>s==='registered')){set(x.out,f.every(s=>s==='registered')?'Fully registered and finalized.':'Registered at latest common block; wait for finalization.');allFinal&&=f.every(s=>s==='registered');continue;}
   allFinal=false;
   if(!l.every(s=>s==='empty')||!f.every(s=>s==='empty')){set(x.out,'Partial/conflicting state. Stop.');continue;}
   if(!closed){set(x.out,'All slots empty. Registration is blocked while mint is open.');continue;}
   const tx={from:owner,to:collection,data:x.b.calldata,value:'0x0'};
   const fees=await Promise.all(urls.map(async u=>{if(await rpc(u,'eth_call',[tx,'latest'])!=='0x')throw Error('Simulation did not pass');return BigInt(await rpc(u,'eth_estimateGas',[tx]))*BigInt(await rpc(u,'eth_gasPrice'));}));
   set(x.out,'All slots empty; both simulations passed. Estimated execution gas fee: '+fees.map(v=>String(v)+' wei').join(' / ')+'. L1 fees extra. Copy and immediately re-simulate in BaseScan.');x.copy.disabled=false;
  }
  if(allFinal)set($('status'),'Both batches registered and finalized. Reconcile inventory and restore previous mint switches in ISLANDS.');
  readyAt=Date.now();
 }catch(e){lock();set($('status'),'Review blocked: '+e.message);}finally{$('review').disabled=false;}
}
$('review').disabled=true;init().then(()=>$('review').disabled=false).catch(e=>{lock();set($('status'),'Package blocked: '+e.message);});
