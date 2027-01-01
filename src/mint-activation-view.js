import {mountReleaseInventory} from './release-inventory-view.js';
import {formatUnits,verifyMessage,verifyTypedData} from 'viem';
import {withTimeout} from './wallet-connection.js';
import {createAdminPreview} from './admin-preview.js';
import {mountAdminRandomQueue} from './admin-random-queue-view.js';
import {createAdminBaseClient} from './admin-base-client.js';
import {NATIVE_OWNER_TRANSACTION,activationVisible,activationReadable,activationAllowed,readActivation,activationPlan,executeActivation} from './mint-activation.js';
export function mountMintActivation({root,shortcut,config,getAdmin,getWallet,onOpen=()=>{},onVerify=()=>{},onConfirmed=()=>{}}){
 if(!root||!config)return;
 const client=createAdminBaseClient();
 root.innerHTML='<h2>Administrator · Mint controls</h2><p>Opening paid mint makes it public. Discovery and Expedition also require the random switch. Closing a switch does not cancel existing requests. Changes require an owner transaction on Base.</p><p data-access role="status"></p><button class="outline" type="button" data-verify hidden>Verify administrator</button><button class="outline" type="button" data-message hidden>Alternative: verify wallet message</button><button class="outline" type="button" data-direct hidden>Use direct owner transaction</button><button class="outline" type="button" data-exit hidden>Lock mint controls</button><button class="outline" type="button" data-refresh>Read mint status</button><p data-state></p><button class="outline" type="button" data-paid hidden></button><button class="outline" type="button" data-random hidden></button><p data-review role="status" aria-live="polite"></p><button class="primary" type="button" data-confirm hidden>Confirm in wallet</button><p><a data-link hidden target="_blank" rel="noopener noreferrer">View transaction on BaseScan</a></p><section data-admin-random-queue></section><section data-release-inventory hidden></section>';
 const q=s=>root.querySelector(s),refresh=q('[data-refresh]'),paid=q('[data-paid]'),random=q('[data-random]'),state=q('[data-state]'),status=q('[data-review]'),confirm=q('[data-confirm]'),link=q('[data-link]'),access=q('[data-access]'),verify=q('[data-verify]'),message=q('[data-message]'),exit=q('[data-exit]'),direct=q('[data-direct]');
 if(shortcut)shortcut.onclick=onOpen;
 let snapshot=null,prepared=null,busy=false,revision=0,nativeReview=null,nativeTimer=null;
 let queueView=null,releaseView=null;
 function clearNativeReview(){nativeReview=null;clearTimeout(nativeTimer);nativeTimer=null;}
 // The Farcaster gallery session is deliberately not a mint-control credential.
 const farcasterSession=createAdminPreview({scope:'mint-controls',origin:location.origin,
  verify:async payload=>{try{if(await verifyMessage(payload))return true;}catch{}return client.verifyMessage(payload);},
  verifyTyped:async payload=>{try{if(await verifyTypedData(payload))return true;}catch{}return client.verifyTypedData(payload);},
  onChange:()=>{clearNativeReview();invalidate();},onProgress:t=>{status.textContent=t;}});
 const directReady=()=>{const w=getWallet();return !!nativeReview&&w.source==='farcaster'&&w.provider===nativeReview.provider&&w.address?.toLowerCase()===nativeReview.address&&Date.now()<nativeReview.expiry;};
 const adminForMint=()=>getWallet().source==='farcaster'?(farcasterSession.state().active?true:directReady()?NATIVE_OWNER_TRANSACTION:false):getAdmin()===true;
 const allowed=()=>activationAllowed(config,getWallet(),adminForMint());
 const readable=()=>activationReadable(config,getWallet());
 function bindFarcaster(){clearNativeReview();const w=getWallet();farcasterSession.bind(w.source==='farcaster'?w.provider:null,w.source==='farcaster'&&w.address?[w.address]:[]);invalidate();}
 async function verifyFarcaster(typed){
  if(busy||farcasterSession.state().busy)return;
  const w=getWallet();if(w.source!=='farcaster'||!activationVisible(config,w))return;
  busy=true;status.textContent='Checking connected Base wallet…';render();
  try{const chain=await withTimeout(w.provider.request({method:'eth_chainId'}),5000,'Wallet chain lookup timed out.');const current=getWallet();if(current.source!=='farcaster'||current.provider!==w.provider||current.address?.toLowerCase()!==w.address?.toLowerCase())throw Error('Wallet changed; verify again.');if(BigInt(chain)!==8453n)throw Error('Connect your owner wallet on Base first.');await farcasterSession.enter({typed});status.textContent='Mint-control wallet signature verified. Read mint status before changing a switch.';}
  catch(e){status.textContent=e.message||'Wallet signature verification failed.';}
  finally{busy=false;render();}
 }
 verify.onclick=()=>getWallet().source==='farcaster'?verifyFarcaster(true):onVerify();
 message.onclick=()=>verifyFarcaster(false);
 direct.onclick=async()=>{
  if(busy||farcasterSession.state().busy)return;
  const w=getWallet();if(w.source!=='farcaster'||!readable())return;
  busy=true;status.textContent='Checking owner wallet on Base. No transaction requested…';render();
  try{
   const [chain,accounts]=await withTimeout(Promise.all([w.provider.request({method:'eth_chainId'}),w.provider.request({method:'eth_accounts'})]),5000,'Wallet lookup timed out.');
   const current=getWallet();if(current.source!=='farcaster'||current.provider!==w.provider||current.address?.toLowerCase()!==w.address?.toLowerCase()||accounts?.[0]?.toLowerCase()!==w.address?.toLowerCase()||BigInt(chain)!==8453n)throw Error('Connect the original owner wallet on Base.');
   clearNativeReview();nativeReview={provider:w.provider,address:w.address.toLowerCase(),expiry:Date.now()+30*60*1000};
   nativeTimer=setTimeout(()=>{clearNativeReview();invalidate();},30*60*1000);
   status.textContent='Direct owner transaction review enabled. No signature or transaction has been sent. Read mint status and select a switch; your wallet must confirm the actual transaction.';
  }catch(e){clearNativeReview();status.textContent=e.message||'Wallet lookup failed.';}
  finally{busy=false;render();}
 };
 exit.onclick=()=>{clearNativeReview();farcasterSession.exit();status.textContent='Mint controls locked.';};
 function render(){const w=getWallet(),visible=activationVisible(config,w),authorized=allowed();root.hidden=!visible;if(shortcut)shortcut.hidden=!visible;const native=w.source==='farcaster',signing=native&&farcasterSession.state().busy;access.textContent=!visible?'':!authorized?(native?'Owner wallet detected. Verify a wallet signature or use direct owner transaction review. Farcaster gallery access alone does not authorize changes.':'Owner wallet detected. Verify administrator to enable mint switches.'):directReady()?'Direct owner transaction mode. The contract checks ownership; each change must be confirmed in your wallet.':'Owner wallet and mint controls verified. Each change needs a separate wallet transaction.';verify.textContent=native?'Verify mint controls on Base':'Verify administrator';verify.hidden=!visible||authorized;verify.disabled=busy||signing;message.hidden=!visible||!native||authorized;message.disabled=busy||signing;direct.hidden=!visible||!native||authorized;direct.disabled=busy||signing;exit.hidden=!visible||!native||!authorized;exit.disabled=busy;refresh.disabled=busy||signing||!readable();paid.hidden=random.hidden=!snapshot||!authorized;paid.disabled=random.disabled=busy||!authorized;confirm.disabled=busy||!authorized;confirm.hidden=!prepared||!authorized;if(snapshot){state.textContent='Paid mint: '+(snapshot.paid?'OPEN':'CLOSED')+' · Random mint: '+(snapshot.random?'OPEN':'CLOSED')+' · '+snapshot.available+' available · '+snapshot.pending+' pending draws. '+(config.mintAsset||config.assets[0]).label+' prices: '+snapshot.prices.map(p=>formatUnits(p,(config.mintAsset||config.assets[0]).decimals)).join(' / ')+'.';paid.textContent=(snapshot.paid?'Close':'Open')+' paid mint';random.textContent=(snapshot.random?'Close':'Open')+' random mint';random.disabled=busy||!authorized||(!snapshot.random&&(!snapshot.paid||!snapshot.randomReady));}else state.textContent='Read live contract status before changing a switch.';queueView?.render();releaseView?.render();}
 function invalidate(){revision++;snapshot=null;prepared=null;render();queueView?.invalidate();releaseView?.invalidate();}
 document.addEventListener('islands-wallet-changed',bindFarcaster);document.addEventListener('islands-admin-changed',invalidate);
 async function load(){if(busy||!readable())return;busy=true;prepared=null;snapshot=null;const ticket=++revision;status.textContent='Reading Base…';render();try{const s=await readActivation(client,config,getWallet());if(ticket===revision&&readable()){snapshot=s;status.textContent=!allowed()?'Read-only status verified. Unlock mint controls to make changes.':s.randomReady?'Status verified.':'Randomness configuration unavailable; opening random mint disabled.';}}catch(e){if(ticket===revision)status.textContent='Could not read live Base status. No mint switch was changed. Retry Read mint status. '+(e.shortMessage||e.message);}finally{busy=false;render();}}
 refresh.onclick=load;
 function review(kind){if(busy||!snapshot||!allowed())return;prepared=null;try{const w=getWallet(),p=activationPlan(config,w,adminForMint(),snapshot,kind,!snapshot[kind]);prepared={...p,w,snapshot,at:Date.now()};status.textContent=(p.enabled?'OPEN':'CLOSE')+' '+(kind==='paid'?'paid mint for the public':'Discovery and Expedition')+' on Base. Gas only. No tokens transferred. Review the transaction in your wallet.';}catch(e){status.textContent=e.message;}render();}
 paid.onclick=()=>review('paid');random.onclick=()=>review('random');
 confirm.onclick=async()=>{if(busy||!prepared||!allowed())return;const p=prepared;prepared=null;busy=true;render();try{const h=await executeActivation({client,config,wallet:p.w,getWallet,getAdmin:adminForMint,reviewed:p,storage:localStorage,locks:navigator.locks,onStatus:t=>status.textContent=t,onHash:h=>{link.href='https://basescan.org/tx/'+h;link.hidden=false;}});status.textContent='Confirmed on Base: '+(p.enabled?'opened':'closed')+' '+p.kind+' mint. Read status to verify both switches.';snapshot=null;onConfirmed();}catch(e){status.textContent=(e.shortMessage||e.message)+' Check wallet and transaction history before retrying.';snapshot=null;}finally{busy=false;render();}};
 releaseView=mountReleaseInventory({root:q("[data-release-inventory]"),allowed,readStatus:()=>readActivation(client,config,getWallet()),client,config,getWallet});
 queueView=mountAdminRandomQueue({root:q('[data-admin-random-queue]'),shortcut,client,config,getWallet,getAdmin:adminForMint,parentBusy:()=>busy,onConfirmed});
 bindFarcaster();
}
