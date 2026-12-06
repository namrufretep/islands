import {createPublicClient,http,fallback} from 'viem';
import {base} from 'viem/chains';
import {supportsAtomicRecovery} from './atomic-recovery.js';
import {planAtomicCheckout,submitAtomicCheckout,checkAtomicCheckout,readAtomicCheckoutRecord} from './atomic-checkout.js';
const atomicPreview=import.meta.env.VITE_ISLANDS_ATOMIC_CHECKOUT === 'true';
import {MAINNET_RPC} from './launch-config.js';
import {normalizeSelection} from './key-checkout.js';
import {executeFlexiblePlan,flexiblePendingKey,recoverSubmittedApproval} from './flexible-transactions.js';
import {readFlexibleSnapshot,validateFlexibleBrowserQuote,planFlexibleCheckout,flexibleReviewText} from './flexible-browser-checkout.js';

export function mountFlexibleCheckoutReview({container,config,getWallet,getSelection,onConnect,getAvailability}){
 if(!container||!config)return;
 const rpcUrls=[MAINNET_RPC,'https://base.publicnode.com'];
 const client=createPublicClient({chain:base,transport:fallback(rpcUrls.map(url=>http(url,{retryCount:0,timeout:12000})),{retryCount:1})});
 const receiptClients=rpcUrls.map(url=>createPublicClient({chain:base,transport:http(url,{retryCount:1,timeout:12000})}));
 container.hidden=config.authorization==='owner-operated-read-only';
 container.innerHTML='<details data-options><summary>Payment options</summary><label>Payment asset <select aria-label="Payment asset"></select></label><label style="display:flex;align-items:center;gap:10px"><input type="checkbox" style="width:20px;height:20px;padding:0;flex:none"> <span>Use full price (no staking discount)</span></label></details><button type="button" class="primary">Review mint</button><small data-release-note></small><button type="button" class="primary" data-submit hidden>Confirm in wallet</button><a data-tx hidden target="_blank" rel="noopener noreferrer">View on BaseScan</a><p role="status" aria-live="polite"></p><button type="button" class="outline" data-recover-approval hidden>Verify previous token approval (no gas)</button><button type="button" class="outline" data-atomic-submit hidden>Approve + Mint together</button><button type="button" class="outline" data-atomic-check hidden>Check combined checkout · no gas</button>';
 if(config.authorization==='owner-operated-read-only'){
  container.innerHTML='<h3>Flexible mint · production verification</h3><p>Owner-operated release preparation. No external audit. Mint and discount signing are not enabled. The live catalog below reads the verified deployed contract; no payments or wallet approvals are requested.</p>';
  return;
 }
 const select=container.querySelector('select'),full=container.querySelector('input'),button=container.querySelector('button'),status=container.querySelector('[role=status]');
 const directOnly=config.ownerDirectOnly===true,fullOnly=directOnly||(config.ownerAllModes===true&&!config.ownerQuotes),canCheckout=config.transactions||config.checkoutTransactions;
 full.checked=fullOnly;full.disabled=fullOnly;
 if(config.assets.length===1)select.parentElement.hidden=true;
 container.querySelector('[data-options]').hidden=fullOnly&&config.assets.length===1;
 for(const a of config.assets){const option=document.createElement('option');option.value=a.address;option.textContent=a.label;select.append(option);}
 const submit=container.querySelector('[data-submit]'),txLink=container.querySelector('[data-tx]');
 const recover=container.querySelector('[data-recover-approval]');
 const atomicSubmit=container.querySelector('[data-atomic-submit]'),atomicCheck=container.querySelector('[data-atomic-check]');
 let sequence=0,reviewed=null,busy=false,approvalCheckAt=0;
 function pendingRecord(){try{const a=getWallet().address;return a?JSON.parse(localStorage.getItem(flexiblePendingKey(config.collection,a))||'null'):null;}catch{return null;}}
 const invalidate=()=>{sequence++;reviewed=null;submit.hidden=true;atomicSubmit.hidden=true;status.textContent='';};
 const refresh=()=>{
  const a=getAvailability?.(),s=getSelection();
  const closed=getAvailability&&(!a?.open||(s.mode!=='direct'&&!a.randomOpen));
  const missing=s.mode==='direct'&&!s.editionId||s.mode==='regional'&&!s.regionLabel;
  const record=pendingRecord();recover.hidden=!record||!['approve','reset'].includes(record.action)||!/^0x[0-9a-f]{64}$/i.test(record.hash||'');recover.disabled=busy;atomicCheck.hidden=record?.action!=='atomic-checkout';atomicCheck.disabled=busy;
  button.disabled=busy||!!closed||!!missing||!canCheckout||!!record;
  button.textContent=record?(recover.hidden?'Previous transaction unresolved':'Checking previous approval…'):closed?(a?'Mint not open yet':'Checking availability…'):missing?(s.mode==='direct'?'Choose an island':'Choose a region'):'Review mint';
 };
 const changed=()=>{invalidate();refresh();const account=getWallet().address;try{const raw=account?localStorage.getItem(flexiblePendingKey(config.collection,account)):null;const pending=raw?JSON.parse(raw):null;if(/^0x[0-9a-f]{64}$/i.test(pending?.hash||''))showHash(pending.hash);}catch{}};
 document.addEventListener('islands-mint-selection-changed',changed);
 document.addEventListener('islands-wallet-changed',changed);
 document.addEventListener('islands-mint-availability-changed',changed);
 const showHash=hash=>{txLink.href='https://basescan.org/tx/'+hash;txLink.hidden=false;};
 const lock=value=>{busy=value;select.disabled=submit.disabled=atomicSubmit.disabled=value;full.disabled=value||fullOnly;refresh();};
 select.onchange=full.onchange=invalidate;
 button.onclick=async()=>{
  if(busy||button.disabled)return;invalidate();
  const selectionPreview=getSelection();
  if(directOnly&&selectionPreview.mode!=='direct'){status.textContent='Random mint is not enabled yet. You can explore all modes.';return;}
  if(selectionPreview.mode==='direct'&&!selectionPreview.editionId){status.textContent='Choose an island and orientation first.';return;}
  if(selectionPreview.mode==='regional'&&!selectionPreview.regionLabel){status.textContent='Choose a region first.';return;}
  const wallet=getWallet();if(!wallet.provider||!wallet.address){onConnect?.();return;}
  const ticket=++sequence,selectionInput=getSelection(),paymentToken=select.value,useFull=fullOnly||full.checked;
  lock(true);status.textContent='Reading Base…';
  try{
   const selection=normalizeSelection(selectionInput);
   const request={config,account:wallet.address,selection,paymentToken};
   let s=await readFlexibleSnapshot(client,request),signed=null,payload=null;
   if(!useFull){
    const body={action:'flexible-quote',payer:wallet.address,recipient:wallet.address,paymentToken,mode:selection.mode,...(selection.mode==='direct'?{tokenId:String(selection.tokenId)}:{region:selection.region})};
    const response=await fetch('/api/staking-quote',{method:'POST',headers:{'content-type':'application/json'},cache:'no-store',body:JSON.stringify(body),signal:AbortSignal.timeout(60000)});
    if(!response.ok)throw Error('Verified discount unavailable. Retry or explicitly select full price.');
    payload=await response.json();s=await readFlexibleSnapshot(client,request);signed=await validateFlexibleBrowserQuote(payload,s);
   }
   const p=planFlexibleCheckout(s,signed);
   if(ticket!==sequence||getWallet().address?.toLowerCase()!==wallet.address.toLowerCase()||getWallet().provider!==wallet.provider||JSON.stringify(getSelection())!==JSON.stringify(selectionInput))throw Error('Selection or wallet changed. Review again.');
   status.textContent=flexibleReviewText(s,p,signed)+' Next step: '+({mint:'exact allowance already present; review mint',approve:'approve exact amount',reset:'reset previous nonmatching allowance to zero'}[p.action])+'.';
   if(canCheckout){
    const pending=localStorage.getItem(flexiblePendingKey(config.collection,wallet.address));
    if(pending){const record=JSON.parse(pending);if(/^0x[0-9a-f]{64}$/i.test(record.hash||''))showHash(record.hash);throw Error('Previous transaction unresolved. Check wallet and BaseScan before retrying.');}
    reviewed={wallet,selection,selectionInput,paymentToken,useFull,p,payload,reviewedAt:Date.now()};submit.textContent=({mint:'Confirm mint in wallet',approve:'Approve exact amount',reset:'Reset allowance to zero'}[p.action]);submit.hidden=false;
    if(atomicPreview&&useFull&&p.action==='approve'&&await supportsAtomicRecovery(wallet)&&ticket===sequence&&getWallet().provider===wallet.provider&&getWallet().address?.toLowerCase()===wallet.address.toLowerCase()){
     reviewed.atomic=planAtomicCheckout(s);atomicSubmit.hidden=false;
    }
   }else status.textContent+=' Review only — transactions disabled.';
  }catch(e){if(ticket===sequence)status.textContent=e.shortMessage||e.message||'Checkout unavailable.';}
  finally{lock(false);}
 };
 container.querySelector('[data-release-note]').textContent=canCheckout&&(config.ownerAllModes||config.ownerDirectOnly)?'Not externally audited. Confirm each transaction in your wallet.':'Confirm each transaction in your wallet.';
 async function verifyApproval(){if(busy||recover.hidden)return;approvalCheckAt=Date.now();invalidate();lock(true);const wallet=getWallet();status.textContent='Checking approval on two Base RPCs. No new transaction.';try{await recoverSubmittedApproval({clients:receiptClients,config,wallet,getWallet,storage:localStorage,locks:navigator.locks});if(getWallet().address?.toLowerCase()===wallet.address.toLowerCase()&&getWallet().provider===wallet.provider)status.textContent='Step 1 complete: token approval verified. Press Review mint to continue. No new approval needed if the price is unchanged.';}catch(e){if(getWallet().address?.toLowerCase()===wallet.address.toLowerCase()&&getWallet().provider===wallet.provider)status.textContent=(e.shortMessage||e.message)+' · Automatic recheck while this page is open. Do not approve again.';}finally{lock(false);}}
 recover.onclick=verifyApproval;
 setInterval(()=>{if(!document.hidden&&!container.closest('.page')?.hidden&&!busy&&!recover.hidden&&Date.now()-approvalCheckAt>=15000)void verifyApproval();},5000);
 async function checkCombined(){
  if(busy)return;const w=getWallet();invalidate();lock(true);status.textContent='Checking original combined checkout. No new payment.';
  try{
   const result=await checkAtomicCheckout({client,config,wallet:w,getWallet,storage:localStorage,locks:navigator.locks});
   if(getWallet().address?.toLowerCase()!==w.address.toLowerCase()||getWallet().provider!==w.provider)return;
   if(result.kind==='pending'){status.textContent='Combined checkout pending. Do not pay again.';return;}
   showHash(result.hash);
   status.textContent=result.kind==='mint'?'Mint confirmed · NFT #'+result.tokenId:'Payment confirmed. Follow discovery progress below; do not pay again.';
   if(result.kind==='mint')document.dispatchEvent(new Event('islands-mint-confirmed'));
   else document.dispatchEvent(new CustomEvent('islands-random-request',{detail:{account:w.address,id:String(result.drawId)}}));
  }catch(e){status.textContent=(e.shortMessage||e.message)+' Check your wallet before retrying.';}finally{lock(false);}
 }
 atomicCheck.onclick=checkCombined;
 atomicSubmit.onclick=async()=>{
  if(busy||!atomicPreview||!reviewed?.atomic||!canCheckout)return;
  const r=reviewed;invalidate();lock(true);
  try{
   const context=()=>{if(Date.now()-r.reviewedAt>90000||select.value!==r.paymentToken||!full.checked||JSON.stringify(getSelection())!==JSON.stringify(r.selectionInput))throw Error('Selection or price review expired. Review again.');};
   context();status.textContent='Confirm exact approval and mint together in your wallet. No unlimited approval.';
   await submitAtomicCheckout({client,config,wallet:r.wallet,getWallet:()=>{context();return getWallet();},storage:localStorage,locks:navigator.locks,selection:r.selection,paymentToken:r.paymentToken,reviewed:r.atomic});
  }catch(e){status.textContent=e.shortMessage||e.message;}finally{lock(false);}
  if(getWallet().provider===r.wallet.provider&&getWallet().address?.toLowerCase()===r.wallet.address.toLowerCase()&&readAtomicCheckoutRecord(localStorage,config.collection,r.wallet.address))void checkCombined();
 };
 changed();
 submit.onclick=async()=>{
  if(busy||!reviewed||!canCheckout)return;
  const r=reviewed;invalidate();lock(true);
  try{
   const context=()=>{if(Date.now()-r.reviewedAt>90000||select.value!==r.paymentToken||full.checked!==r.useFull||JSON.stringify(getSelection())!==JSON.stringify(r.selectionInput))throw Error('Selection or price review expired. Review again.');};
   context();
   const result=await executeFlexiblePlan({client,receiptClients,config,wallet:r.wallet,getWallet:()=>{context();return getWallet();},selection:r.selection,paymentToken:r.paymentToken,reviewed:r.p,payload:r.payload,storage:localStorage,locks:navigator.locks,onStatus:message=>{status.textContent=message;},onHash:showHash});
   status.textContent=result.kind==='mint'?'Mint confirmed · NFT #'+result.tokenId:result.kind==='draw'?'Payment confirmed. Your island is being discovered. Follow the progress below; do not pay again.':'Step 1 complete: token approval confirmed. No NFT purchased yet. Press Review mint for the next step.';if(result.kind==='mint')document.dispatchEvent(new Event('islands-mint-confirmed'));if(result.kind==='draw')document.dispatchEvent(new CustomEvent('islands-random-request',{detail:{account:r.wallet.address,id:String(result.drawId)}}));
  }catch(e){status.textContent=(e.shortMessage||e.message||'Transaction not confirmed.')+' Check your wallet before retrying.';}
  finally{lock(false);}
 };
}
