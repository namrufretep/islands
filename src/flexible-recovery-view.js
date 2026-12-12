import {createPublicClient,http,fallback,formatUnits,encodeFunctionData} from 'viem';
import {base} from 'viem/chains';
import {supportsAtomicRecovery,batchRecoveryPlan,submitAtomicRecovery,checkAtomicRecovery,readBatchRecord} from './atomic-recovery.js';
const atomicPreview=import.meta.env.VITE_ISLANDS_ATOMIC_RECOVERY === 'true';
import {MAINNET_RPC} from './launch-config.js';
import {rememberDraw,rememberedDraw,drawProgress,renderFlexibleCountdown} from './mint-progress.js';
import {readRecovery,recoveryPlan,readFlexibleRewards,flexibleRewardsAbi,executeRecoveryAction} from './flexible-recovery.js';
const same=(a,b)=>a?.toLowerCase()===b?.toLowerCase();
export function mountFlexibleRecovery({root,rewards,countdown,config,getWallet,onConnect,onCollection=()=>{}}){
 if(!root||!rewards||!config)return;
 const client=createPublicClient({chain:base,transport:fallback([http(MAINNET_RPC,{retryCount:0,timeout:10000}),http('https://base.publicnode.com',{retryCount:0,timeout:10000})],{retryCount:1})});
 root.hidden=false;rewards.hidden=false;
 root.innerHTML='<h2>Your discovery progress</h2><p data-progress>Connect your wallet to check your island.</p><progress data-bar max="3" value="0" aria-label="Discovery progress" hidden></progress><button type="button" class="outline" data-refresh>Check requests</button><details><summary>Recover an earlier request</summary><label>Request ID <input inputmode="numeric" placeholder="Active request"></label><p>Use your original request ID, not a new purchase. Refunds retain the original payment asset.</p></details><p role="status" aria-live="polite"></p><div data-actions></div>';
 rewards.innerHTML='<h2>Collector Rewards</h2><p>Round rules are fixed for the current round; balances remain separate by payment asset.</p><button type="button" class="outline" data-refresh>Refresh rewards</button><p role="status" aria-live="polite"></p><div data-actions></div>';
 const input=root.querySelector('input'),rs=root.querySelector('[role=status]'),ra=root.querySelector('[data-actions]'),ps=rewards.querySelector('[role=status]'),pa=rewards.querySelector('[data-actions]');
 let busy=false,version=0,waiting=false,refreshQueued=false;const progress=root.querySelector('[data-progress]'),bar=root.querySelector('[data-bar]');
 const storage={getItem:k=>{try{return localStorage.getItem(k);}catch{return null;}},setItem:(k,v)=>{try{localStorage.setItem(k,v);}catch{}}};
 const refreshRequest=()=>{if(busy){refreshQueued=true;return;}if(getWallet().address)void loadRequest();};
 const drain=()=>{if(refreshQueued){refreshQueued=false;queueMicrotask(refreshRequest);}};
 const updateProgress=s=>{const p=drawProgress(s);progress.textContent=p.text;bar.hidden=p.step===0;bar.value=p.step;waiting=p.waiting;};
 const invalidate=()=>{version++;ra.replaceChildren();pa.replaceChildren();};
 input.oninput=()=>{waiting=false;invalidate();};
 function addButton(parent,label,fn){const b=document.createElement('button');b.type='button';b.className='outline';b.textContent=label;b.onclick=fn;parent.append(b);}
 function wallet(){const w=getWallet();if(!w.provider||!w.address){onConnect?.();throw Error('Connect wallet first');}return w;}
 function amount(a,n){return formatUnits(n,a.decimals)+' '+a.label;}
 async function send(w,prepare,status,refreshOwnership=false,after=null){
  if(busy||!(config.transactions||config.recoveryTransactions))return;busy=true;invalidate();
  try{
   const h=await executeRecoveryAction({client,config,wallet:w,getWallet,storage:localStorage,locks:navigator.locks,prepare,onStatus:t=>status.textContent=t,onHash:h=>status.textContent='Submitted: '+h});if(refreshOwnership)document.dispatchEvent(new Event('islands-mint-confirmed'));
   status.textContent='Confirmed on Base. Refresh the status. ';const a=document.createElement('a');a.href='https://basescan.org/tx/'+h;a.target='_blank';a.rel='noopener noreferrer';a.textContent='View transaction';status.append(a);
   if(after&&same(w.address,getWallet().address))after();
  }catch(e){status.textContent=e.shortMessage||e.message||'Transaction not confirmed';}finally{busy=false;drain();}
 }
 async function checkBatch(w){
  if(busy)return;busy=true;invalidate();rs.textContent='Checking original combined wallet request. No new transaction.';
  try{
   const result=await checkAtomicRecovery({client,config,wallet:w,getWallet,storage:localStorage,locks:navigator.locks});
   if(!same(w.address,getWallet().address))return;
   if(result.kind==='confirmed'){
    waiting=false;progress.textContent='Island delivered! Your NFT is now minted.';bar.hidden=false;bar.value=3;
    rs.textContent='Confirmed on Base. ';const a=document.createElement('a');a.href='https://basescan.org/tx/'+result.hash;a.target='_blank';a.rel='noopener noreferrer';a.textContent='View transaction';rs.append(a);
    addButton(ra,'View My Islands',onCollection);document.dispatchEvent(new Event('islands-mint-confirmed'));
   }else if(result.kind==='failed'){rs.textContent='Combined wallet request failed. Original paid draw remains available.';refreshQueued=true;}
   else{rs.textContent='Combined wallet request pending. Do not submit again.';addButton(ra,'Check combined request · no gas',()=>checkBatch(w));}
  }catch(e){rs.textContent=e.shortMessage||e.message;addButton(ra,'Check combined request · no gas',()=>checkBatch(w));}finally{busy=false;drain();}
 }
 async function startBatch(w,reviewed){
  if(busy)return;busy=true;invalidate();rs.textContent='Confirm Reveal + Receive together in your wallet. Gas only; no new token payment.';
  try{await submitAtomicRecovery({client,config,wallet:w,getWallet,storage:localStorage,locks:navigator.locks,reviewed});}
  catch(e){rs.textContent=e.shortMessage||e.message;}
  finally{busy=false;if(same(w.address,getWallet().address)){if(readBatchRecord(localStorage,config.collection,w.address))void checkBatch(w);else refreshRequest();}drain();}
 }
 async function loadRequest(){
  if(busy)return;busy=true;invalidate();const ticket=version;rs.textContent='Reading Base…';
  try{
   const w=wallet();if(readBatchRecord(localStorage,config.collection,w.address)){waiting=false;rs.textContent='Combined wallet request unresolved. Check status before any new transaction.';addButton(ra,'Check combined request · no gas',()=>checkBatch(w));return;}let s=await readRecovery(client,config,w.address,input.value.trim()||rememberedDraw(storage,config.collection,w.address));
   if(!input.value.trim()&&!s.actions.own&&!s.actions.ownClaim){const active=await readRecovery(client,config,w.address,'');if(active.actions.own||active.actions.ownClaim)s=active;}
   if(ticket!==version||!same(w.address,getWallet().address))throw Error('Wallet or request changed');
   if(s.id>0n&&(s.actions.own||s.actions.ownClaim)){input.value=String(s.id);rememberDraw(storage,config.collection,w.address,String(s.id));}
   updateProgress(s);
   const asset=config.assets.find(a=>same(a.address,s.draw?.paymentToken));
   rs.textContent=s.actions.own?'Request #'+s.id+' · '+amount(asset,s.draw.price)+' · '+(s.draw.ready?'original randomness received':s.status===3?'callback failed — recover original proof':s.status===null?'oracle status unavailable':'waiting for randomness')+(s.id!==s.head?' · waiting for earlier requests':''):s.actions.ownClaim?'NFT #'+s.claim[0]+' allocated; ready to claim. No further token payment.':'No active request or allocated claim found.';
   for(const a of s.refunds)if(a.amount>0n)rs.textContent+=' Refund available: '+amount(a,a.amount)+'.';
   if(!(config.transactions||config.recoveryTransactions))return;
   const act=(action,token,proof=[])=>send(w,async()=>{
    const fresh=await readRecovery(client,config,w.address,s.id>0n?String(s.id):'');
    const old=recoveryPlan(s,action,token,proof),next=recoveryPlan(fresh,action,token,proof);
    if(old.data!==next.data||old.id!==next.id||old.amount!==next.amount)throw Error('Recovery status changed. Refresh.');
    return {...next,to:config.collection};
   },rs,action==='claim',()=>{if(action==='claim'){waiting=false;progress.textContent='Island delivered! Your NFT is now minted.';bar.hidden=false;bar.value=3;addButton(ra,'View My Islands',onCollection);}else refreshQueued=true;});
   if(s.actions.allocate){
    if(atomicPreview&&same(s.draw.recipient,w.address)&&await supportsAtomicRecovery(w)&&ticket===version&&same(w.address,getWallet().address)){
     const reviewed=batchRecoveryPlan(s,config.collection,w.address);
     addButton(ra,'Reveal + Receive together · gas only',()=>startBatch(w,reviewed));
    }
    if(ticket!==version||!same(w.address,getWallet().address))return;
    addButton(ra,'Reveal my island · gas only',()=>act('allocate'));
   }
   if(s.actions.expire)addButton(ra,'Mark timed-out request refundable',()=>act('expire'));
   if(s.actions.ownClaim)addButton(ra,'Receive my island · gas only',()=>act('claim'));
   for(const a of s.refunds)if(a.amount>0n)addButton(ra,'Withdraw '+amount(a,a.amount),()=>act('refund',a.address));
   if(s.actions.recover){
    const link=document.createElement('a');link.href='https://entropy-explorer.pyth.network/';link.target='_blank';link.rel='noopener noreferrer';link.textContent='Find original Pyth proof';ra.append(link);
    const fields=['Original user contribution','Original provider contribution'].map(label=>{const el=document.createElement('input');el.placeholder=label;el.setAttribute('aria-label',label);ra.append(el);return el;});
    addButton(ra,'Recover same request',()=>act('recover',undefined,fields.map(x=>x.value.trim())));
   }
  }catch(e){rs.textContent=e.shortMessage||e.message||'Recovery unavailable';}finally{busy=false;drain();}
 }
 root.querySelector('[data-refresh]').onclick=loadRequest;
 document.addEventListener('islands-random-request',e=>{const w=getWallet();if(!same(e.detail?.account,w.address))return;rememberDraw(storage,config.collection,w.address,e.detail.id);input.value=e.detail.id;root.scrollIntoView({block:'start',behavior:'smooth'});refreshRequest();});
 document.addEventListener('islands-wallet-changed',()=>{input.value='';waiting=false;invalidate();updateProgress(null);if(!root.closest('.page')?.hidden)refreshRequest();});
 document.addEventListener('islands-page-changed',()=>{if(!root.closest('.page')?.hidden)refreshRequest();if(countdown&&!countdown.closest('.page')?.hidden)void refreshRewards();});
 setInterval(()=>{if(waiting&&!document.hidden&&!root.closest('.page')?.hidden)refreshRequest();},12000);
 async function refreshRewards(){
  if(busy)return;busy=true;invalidate();const ticket=version;ps.textContent='Reading reward pool…';
  try{
   const w=getWallet(),s=await readFlexibleRewards(client,config,w.address);
   if(ticket!==version||!same(w.address,getWallet().address))throw Error('Wallet changed');
   if(countdown)renderFlexibleCountdown(countdown,s);
   ps.textContent='Round '+s.round+' · '+s.paid+' paid artworks · '+s.remaining+' until next reward round · '+s.target+' purchases per round · '+s.bps/100+'% reward contribution · '+s.shares.length+' winners.';
   for(const a of s.assets){
    const line=document.createElement('p');line.textContent=a.label+' pool: '+amount(a,a.fund)+' · Your claimable reward: '+amount(a,a.claimable);pa.append(line);
    if((config.transactions||config.recoveryTransactions)&&w.provider&&a.claimable>0n)addButton(pa,'Claim '+amount(a,a.claimable),()=>send(w,async()=>{
     const fresh=await readFlexibleRewards(client,config,w.address),b=fresh.assets.find(x=>same(x.address,a.address));
     if(b?.claimable!==a.claimable)throw Error('Reward changed. Refresh.');
     return {to:config.pool,data:encodeFunctionData({abi:flexibleRewardsAbi,functionName:'claim',args:[a.address]}),event:'PrizeClaimed',token:a.address,amount:a.claimable};
    },ps));
   }
  }catch(e){ps.textContent=e.shortMessage||e.message||'Reward pool unavailable';if(countdown)countdown.textContent='Live reward progress temporarily unavailable.';}finally{busy=false;drain();}
 }
 rewards.querySelector('[data-refresh]').onclick=refreshRewards;
 if(countdown)countdown.textContent='Next Collector Rewards · reading verified Base data…';
 document.addEventListener('islands-mint-confirmed',()=>{if(countdown&&!countdown.closest('.page')?.hidden)void refreshRewards();});
 if(!root.closest('.page')?.hidden&&getWallet().address)refreshRequest();
 if(countdown&&!countdown.closest('.page')?.hidden)void refreshRewards();
}
