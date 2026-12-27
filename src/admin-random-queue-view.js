import {formatUnits} from 'viem';
import {activationReadable,activationAllowed,readAdminRandomQueue,adminQueuePlan,executeAdminQueue} from './mint-activation.js';
import {canAllocateBlockedQueue} from './random-queue.js';

export function mountAdminRandomQueue({root,shortcut,client,config,getWallet,getAdmin,parentBusy=()=>false,onConfirmed=()=>{}}){
 if(!root||!config)return null;
 root.innerHTML='<h3>Random mint queue</h3><p role="status" aria-live="polite" data-queue-state>Checking shared queue…</p><button class="outline" type="button" data-queue-refresh>Refresh queue status</button><button class="outline" type="button" data-queue-review hidden>Review blocked draw</button><p role="status" aria-live="polite" data-queue-message></p><button class="primary" type="button" data-queue-confirm hidden>Confirm allocation in wallet</button><button class="outline" type="button" data-queue-cancel hidden>Cancel review</button><p><a data-queue-link hidden target="_blank" rel="noopener noreferrer">View queue transaction on BaseScan</a></p>';
 const q=s=>root.querySelector(s),state=q('[data-queue-state]'),status=q('[data-queue-message]'),refresh=q('[data-queue-refresh]'),review=q('[data-queue-review]'),confirm=q('[data-queue-confirm]'),cancel=q('[data-queue-cancel]'),link=q('[data-queue-link]');
 const same=(a,b)=>a?.toLowerCase()===b?.toLowerCase();
 const readable=()=>activationReadable(config,getWallet());
 const authorized=()=>activationAllowed(config,getWallet(),getAdmin())&&(config.transactions||config.recoveryTransactions);
 const visible=()=>readable()&&!document.hidden;
 let snapshot=null,prepared=null,reading=false,sending=false,revision=0;
 function render(){
  const allowed=authorized();
  root.hidden=!readable();
  if(shortcut)shortcut.textContent=snapshot?.blocked?'Mint controls · queue blocked':'Mint controls';
  const busy=reading||sending||parentBusy();
  refresh.disabled=busy||!readable();review.disabled=busy||!allowed;confirm.disabled=busy||!allowed;cancel.disabled=sending;
  review.hidden=!allowed||!canAllocateBlockedQueue(snapshot)||!!prepared;
  confirm.hidden=!allowed||!prepared;cancel.hidden=!prepared;
  if(!snapshot){state.textContent=reading?'Checking shared random mint queue on Base…':'Queue state not verified. Refresh to check.';return;}
  if(snapshot.pending===0n){state.textContent='Queue clear · no pending random draws.';return;}
  const d=snapshot.draw,asset=config.assets.find(a=>same(a.address,d.paymentToken));
  const price=asset?formatUnits(d.price,asset.decimals)+' '+asset.label:'unreviewed payment asset';
  const details='Draw #'+d.id+' · '+price+' · '+snapshot.pending+' pending · payer '+d.payer;
  if(!snapshot.blocked)state.textContent='Admissions open · '+details+' · '+(d.ready?'ready for buyer allocation':'waiting for randomness')+'.';
  else if(d.ready)state.textContent='⚠ Random mint queue BLOCKED · '+details+'. Original randomness is ready. '+(allowed?'Review allocation to restore Discovery and Expedition.':'Unlock mint controls to review safe allocation.');
  else if(snapshot.oracleStatus===3)state.textContent='⚠ Random mint queue BLOCKED · '+details+'. Oracle callback failed; original proof recovery required. Allocation unavailable.';
  else if(snapshot.now>=d.expiresAt&&snapshot.oracleStatus===1)state.textContent='⚠ Random mint queue BLOCKED · '+details+'. Request timed out before randomness arrived. Original buyer can review recovery or refund; no admin allocation available.';
  else state.textContent='⚠ Random mint queue BLOCKED · '+details+'. Waiting for verified original randomness. No allocation available.';
 }
 async function load({manual=false}={}){
  if(reading||sending||parentBusy()||!visible()||(!manual&&prepared))return;
  if(manual){prepared=null;status.textContent='';}
  reading=true;const ticket=++revision,w=getWallet();render();
  try{
   const next=await readAdminRandomQueue(client,config,w);
   if(ticket===revision&&readable()&&same(w.address,getWallet().address)&&w.provider===getWallet().provider){snapshot=next;if(status.textContent.startsWith('Queue status unavailable:'))status.textContent='';}
  }catch(e){if(ticket===revision){snapshot=null;status.textContent='Queue status unavailable: '+(e.shortMessage||e.message);}}
  finally{reading=false;render();}
 }
 function invalidate(){
  revision++;snapshot=null;prepared=null;status.textContent='';render();if(visible())queueMicrotask(()=>load());
 }
 refresh.onclick=()=>load({manual:true});
 review.onclick=()=>{
  if(reading||sending||parentBusy()||!snapshot||!authorized())return;
  try{
   const w=getWallet(),p=adminQueuePlan(config,w,getAdmin(),snapshot);
   prepared={...p,w,snapshot,at:Date.now()};
   status.textContent='Allocate draw #'+p.id+' to its original recipient '+snapshot.draw.recipient+'. Gas only. No new mint payment, token approval, refund, claim or recipient change. The buyer can receive the NFT afterwards.';
  }catch(e){status.textContent=e.message;prepared=null;}
  render();
 };
 cancel.onclick=()=>{prepared=null;status.textContent='Review cancelled. No transaction sent.';render();void load();};
 confirm.onclick=async()=>{
  if(!prepared||reading||sending||parentBusy()||!authorized())return;
  const p=prepared;prepared=null;sending=true;link.hidden=true;render();
  try{
   const h=await executeAdminQueue({client,config,wallet:p.w,getWallet,getAdmin,reviewed:p,storage:localStorage,locks:navigator.locks,onStatus:t=>status.textContent=t,onHash:h=>{link.href='https://basescan.org/tx/'+h;link.hidden=false;}});
   link.href='https://basescan.org/tx/'+h;link.hidden=false;
   status.textContent='Draw #'+p.id+' allocation confirmed on Base. Buyer can now receive the NFT. Checking remaining queue…';snapshot=null;onConfirmed();
  }catch(e){status.textContent=(e.shortMessage||e.message)+' Check your wallet and BaseScan before any retry.';snapshot=null;}
  finally{sending=false;render();void load();}
 };
 // Read-only detection while the owner is connected and the app is visible. No timer
 // creates a transaction, invokes a wallet request or triggers allocation.
 document.addEventListener('islands-page-changed',()=>{if(visible())void load();});
 document.addEventListener('visibilitychange',()=>{if(visible())void load();});
 setInterval(()=>{if(visible())void load();},45000);
 render();if(visible())queueMicrotask(()=>load());
 return {invalidate,render};
}
