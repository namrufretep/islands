import {createPublicClient,http,formatUnits} from 'viem';
import {base} from 'viem/chains';
import {MAINNET_RPC} from './launch-config.js';
import {activationAllowed,readActivation,activationPlan,executeActivation} from './mint-activation.js';
export function mountMintActivation({root,config,getAdmin,getWallet,onConfirmed=()=>{}}){
 if(!root||!config)return;
 const client=createPublicClient({chain:base,transport:http(MAINNET_RPC,{retryCount:1})});
 root.innerHTML='<h2>Administrator · Mint controls</h2><p>Opening paid mint makes it public. Discovery and Expedition also require the random switch. Closing a switch does not cancel existing requests. Changes require an owner transaction on Base.</p><button class="outline" type="button" data-refresh>Read mint status</button><p data-state></p><button class="outline" type="button" data-paid hidden></button><button class="outline" type="button" data-random hidden></button><p data-review role="status" aria-live="polite"></p><button class="primary" type="button" data-confirm hidden>Confirm in wallet</button><p><a data-link hidden target="_blank" rel="noopener noreferrer">View transaction on BaseScan</a></p>';
 const q=s=>root.querySelector(s),refresh=q('[data-refresh]'),paid=q('[data-paid]'),random=q('[data-random]'),state=q('[data-state]'),status=q('[data-review]'),confirm=q('[data-confirm]'),link=q('[data-link]');
 let snapshot=null,prepared=null,busy=false,revision=0;
 const allowed=()=>activationAllowed(config,getWallet(),getAdmin());
 function render(){root.hidden=!allowed();refresh.disabled=busy;paid.hidden=random.hidden=!snapshot;paid.disabled=random.disabled=busy;confirm.disabled=busy;confirm.hidden=!prepared;if(snapshot){state.textContent='Paid mint: '+(snapshot.paid?'OPEN':'CLOSED')+' · Random mint: '+(snapshot.random?'OPEN':'CLOSED')+' · '+snapshot.available+' available · '+snapshot.pending+' pending draws. $KEY prices: '+snapshot.prices.map(p=>formatUnits(p,18)).join(' / ')+'.';paid.textContent=(snapshot.paid?'Close':'Open')+' paid mint';random.textContent=(snapshot.random?'Close':'Open')+' random mint';random.disabled=busy||(!snapshot.random&&(!snapshot.paid||!snapshot.randomReady));}else state.textContent='Read live contract status before changing a switch.';}
 function invalidate(){revision++;snapshot=null;prepared=null;render();}
 document.addEventListener('islands-wallet-changed',invalidate);document.addEventListener('islands-admin-changed',invalidate);
 async function load(){if(busy||!allowed())return;busy=true;prepared=null;snapshot=null;const ticket=++revision;status.textContent='Reading Base…';render();try{const s=await readActivation(client,config,getWallet(),getAdmin());if(ticket===revision&&allowed()){snapshot=s;status.textContent=s.randomReady?'Status verified.':'Randomness configuration unavailable; opening random mint disabled.';}}catch(e){if(ticket===revision)status.textContent=e.shortMessage||e.message;}finally{busy=false;render();}}
 refresh.onclick=load;
 function review(kind){if(busy||!snapshot||!allowed())return;prepared=null;try{const w=getWallet(),p=activationPlan(config,w,getAdmin(),snapshot,kind,!snapshot[kind]);prepared={...p,w,snapshot,at:Date.now()};status.textContent=(p.enabled?'OPEN':'CLOSE')+' '+(kind==='paid'?'paid mint for the public':'Discovery and Expedition')+' on Base. Gas only. No tokens transferred. Review the transaction in MetaMask.';}catch(e){status.textContent=e.message;}render();}
 paid.onclick=()=>review('paid');random.onclick=()=>review('random');
 confirm.onclick=async()=>{if(busy||!prepared||!allowed())return;const p=prepared;prepared=null;busy=true;render();try{const h=await executeActivation({client,config,wallet:p.w,getWallet,getAdmin,reviewed:p,storage:localStorage,locks:navigator.locks,onStatus:t=>status.textContent=t,onHash:h=>{link.href='https://basescan.org/tx/'+h;link.hidden=false;}});status.textContent='Confirmed on Base: '+(p.enabled?'opened':'closed')+' '+p.kind+' mint. Read status to verify both switches.';snapshot=null;onConfirmed();}catch(e){status.textContent=(e.shortMessage||e.message)+' Check wallet and transaction history before retrying.';snapshot=null;}finally{busy=false;render();}};
 render();
}
