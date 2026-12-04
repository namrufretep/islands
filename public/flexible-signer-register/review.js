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
   let r;
   try{r=await fetch(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:m,params:p}),signal:AbortSignal.timeout(35000)});}
   catch(e){
    if(attempt===4)throw Error(new URL(u).hostname+' '+m+' network timeout or connection failure. No transaction sent by this check.');
    $('status').textContent='Connection interrupted on '+new URL(u).hostname+'; retrying read-only check ('+(attempt+2)+'/5)…';
    await sleep(Math.min(8000,1000*2**attempt));continue;
   }
   if([408,429,500,502,503,504].includes(r.status)&&attempt<4){
    $('status').textContent='RPC temporarily unavailable ('+r.status+'); retrying read-only check…';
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
const official=()=>{if(window.location.origin!=='https://islands-kappa.vercel.app')throw Error('Use the official ISLANDS domain.');};
function timeoutRead(provider,method){let timer;return Promise.race([Promise.resolve().then(()=>provider.request({method})),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(method+' timed out. Check wallet.')),10000);})]).finally(()=>clearTimeout(timer));}
async function wallet(provider){if(!provider?.request)throw Error('Open in MetaMask browser');const [a,c]=await Promise.all([timeoutRead(provider,'eth_accounts'),timeoutRead(provider,'eth_chainId')]);if(a?.[0]?.toLowerCase()!==owner||BigInt(c)!==8453n)throw Error('Connect administrator wallet on Base first.');}

const pyth='0x6e7d74fa7d5c90fef9f0512987605a6d546181bb',provider='0x52deaa1c84233f7bb8c8a45baede41091c616506',gasLimit=500000n;
const signer='0x74276eEeb92f1bc63f3ae7289e4041c61ba781b4'.toLowerCase();
const payload='0x9afd8fc7'+signer.slice(2).padStart(64,'0');
const verifierSelector='86d5f37f',versionSelector='a3f966a9';
async function productionIdentity(){
 const r=await fetch('/api/flexible-signer-status',{cache:'no-store',headers:{Accept:'application/json'},signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('Production identity check unavailable.');
 const j=await r.json();if(j.ready!==true||j.signer?.toLowerCase()!==signer||j.scope!=='public_identity_only'||j.mintActivation!==false)throw Error('Production signer identity not confirmed.');
}
const lockKey='islands:signer-config:8453:'+collection,registrationKey='islands:registration:8453:'+collection;
const selectors={entropy:'47ce07cc',provider:'5bf414ac',gas:'caadcea7',defaultProvider:'82ee990c',fee:'7ab2ac36'};
const saved=()=>localStorage.getItem(lockKey);
let busy=false,reviewed=false;
function controls(){$('check').disabled=busy;$('send').disabled=busy||!reviewed||!$('consent').checked||Boolean(saved());$('receipt').disabled=busy;$('consent').disabled=busy;}
async function configAt(at){
 return pair(async u=>{
  const [e,p,g,v,version,signerCode]=await Promise.all([call(u,collection,selectors.entropy,at),call(u,collection,selectors.provider,at),call(u,collection,selectors.gas,at),call(u,collection,verifierSelector,at),call(u,collection,versionSelector,at),rpc(u,'eth_getCode',[signer,at])]);
  if(addr(e)!==pyth||addr(p)!==provider||BigInt(g)!==gasLimit||signerCode!=='0x')throw Error('Pyth or signer identity mismatch.');
  const configured=addr(v)===signer&&BigInt(version)===2n,empty=BigInt(v)===0n&&BigInt(version)===1n;
  if(!configured&&!empty)throw Error('Unexpected existing verifier or version; stop.');
  return {configured};
 });
}
async function inspect(){
 $('status').textContent='Checking production signer identity…';await productionIdentity();
 $('status').textContent='Checking finalized Base inventory on both RPCs…';
 const f=await verify();$('status').textContent='Checking latest Base inventory…';const l=await verify('latest');
 if(f.n!==1008||l.n!==1008)throw Error('Full inventory not confirmed.');
 $('status').textContent='Checking finalized Pyth and current signer configuration…';
 const final=await configAt(f.at),latest=await configAt(l.at);
 $('state').textContent=final.configured?'Signer configured and finalized.':latest.configured?'Signer configured; finality pending.':'Signer not configured. Mint remains closed.';
 return {final,latest};
}
async function fresh(snapshot){
 const {final,latest}=snapshot||await inspect();if(final.configured||latest.configured)throw Error('Already configured; do not send again.');
 $('status').textContent='Simulating configuration on both Base RPCs…';
 const tx={from:owner,to:collection,data:payload,value:'0x0'};
 const rows=await Promise.all(urls.map(async u=>{
  const [n,p,b,g,gp,o,flags]=await Promise.all([rpc(u,'eth_getTransactionCount',[owner,'latest']),rpc(u,'eth_getTransactionCount',[owner,'pending']),rpc(u,'eth_getBalance',[owner,'latest']),rpc(u,'eth_estimateGas',[tx]),rpc(u,'eth_gasPrice'),call(u,collection,'8da5cb5b','latest'),Promise.all(['59edce0d','6143fe33','7788338e','0b0f7743',verifierSelector,versionSelector].map(v=>call(u,collection,v,'latest')))]);
  if(BigInt(n)!==BigInt(p)||addr(o)!==owner||flags.slice(0,-1).some(v=>BigInt(v)!==0n)||BigInt(flags.at(-1))!==1n||BigInt(b)<=BigInt(g)*BigInt(gp))throw Error('Wallet or closed state changed; stop.');
  const [entropyNow,providerNow,callbackGasNow]=await Promise.all([call(u,collection,selectors.entropy,'latest'),call(u,collection,selectors.provider,'latest'),call(u,collection,selectors.gas,'latest')]);if(addr(entropyNow)!==pyth||addr(providerNow)!==provider||BigInt(callbackGasNow)!==gasLimit)throw Error('Pyth configuration changed.');
  if(await rpc(u,'eth_call',[tx,'latest'])!=='0x')throw Error('Simulation failed.');
  return {nonce:BigInt(n).toString(),fee:(BigInt(g)*BigInt(gp)).toString()};
 }));
 if(rows[0].nonce!==rows[1].nonce)throw Error('Nonce disagreement.');
 $('estimate').textContent='Execution estimate: '+rows.map(v=>v.fee).join(' / ')+' wei; L1 fee additional.';
 return {...tx,nonce:hex(rows[0].nonce)};
}
$('check').onclick=async()=>{if(busy)return;busy=true;reviewed=false;$('consent').checked=false;controls();try{official();const x=await inspect();if(x.latest.configured){$('status').textContent='Already configured. Do not send again.';return;}if(saved())throw Error('Previous request unresolved; verify configuration first. Do not retry.');if(localStorage.getItem(registrationKey))throw Error('Outstanding registration request. Reconcile it first.');await fresh(x);reviewed=true;$('status').textContent='Both simulations passed. No transaction sent.';}catch(e){$('status').textContent=e.message;}finally{busy=false;controls();}};
$('consent').onchange=controls;
$('send').onclick=async()=>{if(busy||!reviewed||!$('consent').checked||saved())return;busy=true;controls();try{official();if(!navigator.locks?.request)throw Error('Safe browser locking unavailable.');await navigator.locks.request(registrationKey,{ifAvailable:true},async lock=>{
 if(!lock||saved()||localStorage.getItem(registrationKey))throw Error('Previous registration or configuration unresolved.');
 $('status').textContent='Checking connected MetaMask wallet…';const p=window.ethereum;await wallet(p);const tx=await fresh();await productionIdentity();await wallet(p);
 if(!$('consent').checked||saved())throw Error('Consent or lock changed.');
 localStorage.setItem(lockKey,JSON.stringify({nonce:tx.nonce,data:payload,state:'awaiting-wallet'}));
 $('status').textContent='MetaMask request opened. Confirm once in your wallet, or reject. Do not retry if uncertain.';
 let hash;try{hash=await p.request({method:'eth_sendTransaction',params:[tx]});}catch(e){if(e?.code===4001){localStorage.removeItem(lockKey);throw Error('Rejected in wallet.');}throw Error('Submission uncertain. Do not retry.');}
 if(!/^0x[0-9a-f]{64}$/i.test(hash))throw Error('Submission uncertain. Do not retry.');
 localStorage.setItem(lockKey,JSON.stringify({nonce:tx.nonce,data:payload,hash,state:'submitted'}));$('status').textContent='Submitted: '+hash+'. Verify configuration.';
 });}catch(e){$('status').textContent=e.message;}finally{busy=false;reviewed=false;$('consent').checked=false;controls();}};
$('receipt').onclick=async()=>{if(busy)return;busy=true;reviewed=false;$('consent').checked=false;controls();try{official();const x=await inspect(),record=JSON.parse(saved()||'null');if(!x.latest.configured)throw Error('Configuration not observed yet. Do not retry an unresolved request.');if(record?.hash){await pair(async u=>{const [t,r]=await Promise.all([rpc(u,'eth_getTransactionByHash',[record.hash]),rpc(u,'eth_getTransactionReceipt',[record.hash])]);if(!t||!r||t.hash.toLowerCase()!==record.hash.toLowerCase()||r.transactionHash.toLowerCase()!==record.hash.toLowerCase()||t.from.toLowerCase()!==owner||t.to?.toLowerCase()!==collection||t.input.toLowerCase()!==payload||BigInt(t.value)!==0n||BigInt(t.nonce)!==BigInt(record.nonce)||BigInt(r.status)!==1n||t.blockHash!==r.blockHash||(await rpc(u,'eth_getBlockByNumber',[r.blockNumber,false])).hash!==r.blockHash)throw Error('Receipt identity mismatch. Stop.');return {block:r.blockNumber,hash:r.blockHash};});}
 $('status').textContent=x.final.configured?'Signer configuration finalized on both RPCs. Mint remains closed.':'Signer configuration included on both RPCs. Finality pending. Mint remains closed.';
 }catch(e){$('status').textContent=e.message;}finally{busy=false;controls();}};
try{controls();$('status').textContent='Ready. Start with the check button; no wallet transaction is sent by this check.';}catch(e){$('check').disabled=true;$('send').disabled=true;$('receipt').disabled=true;$('status').textContent='Browser storage unavailable. Open the official page in MetaMask browser. '+e.message;}
