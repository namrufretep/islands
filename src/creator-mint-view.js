import {createPublicClient,http,formatUnits} from 'viem';
import {base} from 'viem/chains';
import {MAINNET_RPC} from './launch-config.js';
import {creatorMintAllowed,reviewCreatorMint,executeCreatorMint,identifyHashlessCreatorIntent,recoverHashlessCreatorLock,recoverConfirmedCreatorLock,isCreatorPendingRecord} from './creator-mint.js';
import {flexiblePendingKey} from './flexible-transactions.js';
export function mountCreatorMint({root,config,getWallet,getSelection,editionIds=[]}){
 if(!root||!config)return;
 const client=createPublicClient({chain:base,transport:http(MAINNET_RPC,{retryCount:1})});
 root.innerHTML='<h3>Creator Mint</h3><p>Owner-only direct issuance to your own collection. Gas only. No paid purchase or collector reward contribution. Choose Destination and an island above. Pending random draws must settle first.</p><button type="button" class="outline" data-review>Review creator mint</button><button type="button" class="primary" data-send hidden>Confirm creator mint in wallet</button><div data-recovery hidden><p>Previous Creator Mint has no transaction hash. Check the original edition and wallet activity on Base before unlocking.</p><label style="display:flex;align-items:center;gap:10px"><input type="checkbox" style="width:20px;height:20px;padding:0;flex:none" data-ack> <span>I checked Farcaster wallet activity, closed any unfinished signing request, and there is no pending transaction. I understand an unseen delayed submission cannot be ruled out completely.</span></label><button type="button" class="outline" data-resolve disabled>Check previous attempt without hash</button></div><p data-pending-info role="status" hidden></p><p data-mint-status role="status" aria-live="polite"></p><div data-confirmed-recovery hidden><p>Verify a completed Creator Mint transaction from BaseScan. This does not send a transaction.</p><input data-recovery-hash aria-label="Previous transaction hash" placeholder="0x… transaction hash"><button type="button" class="outline" data-confirmed-resolve>Verify transaction</button></div><a data-tx hidden target="_blank" rel="noopener noreferrer">View transaction on BaseScan</a><p><a data-wallet-history target="_blank" rel="noopener noreferrer">Check wallet activity on BaseScan</a></p>';
 const review=root.querySelector('[data-review]'),send=root.querySelector('[data-send]'),status=root.querySelector('[data-mint-status]'),link=root.querySelector('[data-tx]');
 const history=root.querySelector('[data-wallet-history]'),pendingInfo=root.querySelector('[data-pending-info]');
 const recovery=root.querySelector('[data-recovery]'),ack=root.querySelector('[data-ack]'),resolve=root.querySelector('[data-resolve]');
 const confirmedRecovery=root.querySelector('[data-confirmed-recovery]'),recoveryHash=root.querySelector('[data-recovery-hash]'),confirmedResolve=root.querySelector('[data-confirmed-resolve]');
 const updateRecovery=()=>{try{const wallet=getWallet(),raw=wallet.address?localStorage.getItem(flexiblePendingKey(config.collection,wallet.address)):null;const intent=identifyHashlessCreatorIntent(config,wallet.address,raw,editionIds);recovery.hidden=!intent;const pending=raw?JSON.parse(raw):null;confirmedRecovery.hidden=!isCreatorPendingRecord(config,wallet.address,raw);if(pending?.hash&&!recoveryHash.value)recoveryHash.value=pending.hash;pendingInfo.hidden=!raw;pendingInfo.textContent=!raw?'':recovery.hidden?'Unresolved local record: '+(pending?.action||'unknown action')+' · '+(pending?.hash||'no transaction hash returned')+'. Do not submit another transaction until wallet history is reconciled.':'Unresolved edition #'+intent.plan.editionId+' · no transaction hash. Use the recovery check above.';if(pending?.action==='creator-mint'&&/^0x[0-9a-f]{64}$/i.test(pending.hash||'')){link.href='https://basescan.org/tx/'+pending.hash;link.hidden=false;}}catch{recovery.hidden=true;confirmedRecovery.hidden=true;pendingInfo.hidden=false;pendingInfo.textContent='Pending transaction record could not be read. Do not retry until verified.';}resolve.disabled=busy||!ack.checked;confirmedResolve.disabled=busy;};
 ack.onchange=updateRecovery;
 let checked=null,busy=false,sequence=0;
 const getEdition=()=>{const s=getSelection();return s.mode==='direct'?s.editionId:'';};
 const refresh=()=>{sequence++;checked=null;send.hidden=true;root.hidden=!creatorMintAllowed(config,getWallet().address);if(!root.hidden)history.href='https://basescan.org/address/'+getWallet().address;else history.removeAttribute('href');review.disabled=busy||!getEdition();status.textContent=getEdition()?'Review this edition before signing.':'Choose Destination and an island first.';updateRecovery();};
 document.addEventListener('islands-wallet-changed',refresh);
 document.addEventListener('islands-mint-selection-changed',refresh);
 review.onclick=async()=>{
  if(busy||!getEdition())return;try{if(localStorage.getItem(flexiblePendingKey(config.collection,getWallet().address))){status.textContent='Previous transaction unresolved. Check wallet activity below before requesting another mint.';updateRecovery();return;}}catch{status.textContent='Pending transaction storage unavailable. No mint requested.';return;}checked=null;send.hidden=true;busy=true;review.disabled=true;
  const wallet=getWallet(),edition=getEdition(),ticket=++sequence;
  status.textContent='Checking owner, edition and gas on Base…';
  try{const p=await reviewCreatorMint(client,config,wallet.address,edition);
   if(ticket!==sequence||getEdition()!==edition||getWallet().provider!==wallet.provider||getWallet().address!==wallet.address)throw Error('Selection or wallet changed');
   checked={p,wallet};status.textContent='Edition #'+edition+' · 0 KEY · estimated execution gas '+formatUnits(p.estimatedGasCost,18)+' ETH (L1 fees extra). Not counted as a paid mint.';send.hidden=false;
  }catch(e){if(ticket===sequence)status.textContent=e.shortMessage||e.message;}
  finally{busy=false;review.disabled=!getEdition();updateRecovery();}
 };
 send.onclick=async()=>{
  if(busy||!checked)return;const {p,wallet}=checked;checked=null;send.hidden=true;busy=true;review.disabled=true;
  try{const result=await executeCreatorMint({client,config,wallet,getWallet,reviewed:p,getEdition,storage:localStorage,locks:navigator.locks,onStatus:t=>status.textContent=t,onHash:h=>{link.href='https://basescan.org/tx/'+h;link.hidden=false;}});
   status.textContent='Creator Mint confirmed · NFT #'+result.tokenId+' · no paid purchase counted.';document.dispatchEvent(new Event('islands-mint-confirmed'));
  }catch(e){status.textContent=(e.shortMessage||e.message)+' Check wallet and transaction history before retrying.';}
  finally{busy=false;review.disabled=!getEdition();updateRecovery();}
 };
 resolve.onclick=async()=>{
  if(busy||!ack.checked||recovery.hidden)return;busy=true;checked=null;send.hidden=true;review.disabled=true;resolve.disabled=true;
  try{const wallet=getWallet();status.textContent='Verifying old attempt on two independent Base RPCs…';
   status.textContent=await recoverHashlessCreatorLock({editionIds,clients:[client,createPublicClient({chain:base,transport:http('https://base.publicnode.com',{retryCount:1})})],config,wallet,getWallet,storage:localStorage,locks:navigator.locks,acknowledged:ack.checked});
  }catch(e){status.textContent=e.shortMessage||e.message;}finally{busy=false;ack.checked=false;review.disabled=!getEdition();updateRecovery();}
 };
 confirmedResolve.onclick=async()=>{
  if(busy||confirmedRecovery.hidden)return;busy=true;checked=null;send.hidden=true;review.disabled=true;updateRecovery();
  try{const wallet=getWallet();status.textContent='Checking finalized transaction on two Base RPCs…';status.textContent=await recoverConfirmedCreatorLock({clients:[client,createPublicClient({chain:base,transport:http('https://base.publicnode.com',{retryCount:1})})],config,wallet,getWallet,storage:localStorage,locks:navigator.locks,transactionHash:recoveryHash.value.trim()});}
  catch(e){status.textContent=e.shortMessage||e.message;}finally{busy=false;review.disabled=!getEdition();updateRecovery();}
 };
 refresh();
}
