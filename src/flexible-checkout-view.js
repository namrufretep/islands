import {createPublicClient,http,fallback,formatUnits} from 'viem';
import {base} from 'viem/chains';
import {supportsAtomicRecovery} from './atomic-recovery.js';
import {planAtomicCheckout,submitAtomicCheckout,checkAtomicCheckout,readAtomicCheckoutRecord} from './atomic-checkout.js';
const atomicPreview=import.meta.env.VITE_ISLANDS_ATOMIC_CHECKOUT === 'true';
import {MAINNET_RPC} from './launch-config.js';
import {ensureBase} from './base-network.js';
import {checkoutAssets} from './usdc-payment.js';
import {normalizeSelection} from './key-checkout.js';
import {assertFlexibleWallet,executeFlexiblePlan,flexiblePendingKey,recoverSubmittedApproval,hashlessApprovalAsset,reviewHashlessApproval} from './flexible-transactions.js';
import {assertMintContinuation} from './mint-continuation.js';
import {readFlexibleSnapshot,validateFlexibleBrowserQuote,planFlexibleCheckout,flexibleReviewText} from './flexible-browser-checkout.js';

export function mountFlexibleCheckoutReview({container,config,getWallet,getSelection,onConnect,getAvailability,getPaymentReady=()=>true}){
 if(!container||!config)return;
 const rpcUrls=[MAINNET_RPC,'https://base.publicnode.com'];
 const client=createPublicClient({chain:base,transport:fallback(rpcUrls.map(url=>http(url,{retryCount:0,timeout:12000})),{retryCount:1})});
 const receiptClients=rpcUrls.map(url=>createPublicClient({chain:base,transport:http(url,{retryCount:1,timeout:12000})}));
 container.hidden=config.authorization==='owner-operated-read-only';
 container.innerHTML='<div class="collector-checkout" data-checkout-summary hidden><h3 data-checkout-title></h3><dl class="edition-traits" data-quote-rows></dl><p data-next-step></p></div><p data-checkout-progress aria-live="polite">1 · Review price → 2 · Approve if needed → 3 · Mint</p><details data-options><summary>Payment options</summary><label>Payment asset <select aria-label="Payment asset"></select></label><label style="display:flex;align-items:center;gap:10px"><input type="checkbox" style="width:20px;height:20px;padding:0;flex:none"> <span>Use full price (no staking discount)</span></label></details><button type="button" class="primary">Review mint</button><small data-release-note></small><button type="button" class="primary" data-submit hidden>Confirm in wallet</button><a data-tx hidden target="_blank" rel="noopener noreferrer">View on BaseScan</a><p role="status" aria-live="polite"></p><button type="button" class="outline" data-my-islands hidden>View My Islands →</button><details data-technical hidden><summary>Transaction details</summary><p data-technical-text></p></details><details data-pending-help hidden open><summary>Check previous wallet request · no gas</summary><p data-pending-info></p><a data-wallet-history target="_blank" rel="noopener noreferrer">Open wallet history on BaseScan ↗</a><label data-hash-label hidden>Original approval transaction hash<input data-approval-hash type="text" autocomplete="off" spellcheck="false" placeholder="0x…"></label><button type="button" class="outline" data-check-hash hidden>Verify original approval</button><div data-no-hash hidden><p>No approval transaction in your wallet history? Close any open wallet confirmation first. An approval alone does not buy an NFT. A late approval can still change the allowance or cost gas.</p><label><input type="checkbox" data-history-checked> I checked my wallet and there is no pending approval or purchase.</label><button type="button" class="outline" data-review-approval disabled>Check allowance &amp; start fresh review · no gas</button></div><small>Never enter a private key. Do not retry a purchase while its status is unknown.</small></details><button type="button" class="outline" data-recover-approval hidden>Verify previous token approval (no gas)</button><button type="button" class="outline" data-atomic-submit hidden>Approve + Mint together</button><button type="button" class="outline" data-atomic-check hidden>Check combined checkout · no gas</button>';
 if(config.authorization==='owner-operated-read-only'){
  container.innerHTML='<h3>Flexible mint · production verification</h3><p>Owner-operated release preparation. No external audit. Mint and discount signing are not enabled. The live catalog below reads the verified deployed contract; no payments or wallet approvals are requested.</p>';
  return;
 }
 const select=container.querySelector('select'),full=container.querySelector('input'),button=container.querySelector('button'),status=container.querySelector('[role=status]');
 const directOnly=config.ownerDirectOnly===true,fullOnly=directOnly||(config.ownerAllModes===true&&!config.ownerQuotes),canCheckout=config.transactions||config.checkoutTransactions;
 full.checked=fullOnly;full.disabled=fullOnly;
 const mintAssets=checkoutAssets(config);
 if(mintAssets.length===1)select.parentElement.hidden=true;
 container.querySelector('[data-options]').hidden=fullOnly&&mintAssets.length===1;
 for(const a of mintAssets){const option=document.createElement('option');option.value=a.address;option.textContent=a.label;select.append(option);}
 const submit=container.querySelector('[data-submit]'),txLink=container.querySelector('[data-tx]');
 const recover=container.querySelector('[data-recover-approval]');
 const pendingHelp=container.querySelector('[data-pending-help]'),pendingInfo=container.querySelector('[data-pending-info]'),history=container.querySelector('[data-wallet-history]'),hashLabel=container.querySelector('[data-hash-label]'),hashInput=container.querySelector('[data-approval-hash]'),checkHash=container.querySelector('[data-check-hash]');
 const noHash=container.querySelector('[data-no-hash]'),historyChecked=container.querySelector('[data-history-checked]'),reviewApproval=container.querySelector('[data-review-approval]');
 const atomicSubmit=container.querySelector('[data-atomic-submit]'),atomicCheck=container.querySelector('[data-atomic-check]');
 let sequence=0,reviewed=null,busy=false,approvalCheckAt=0,continuation=null,completed=null,historyContext='';
 const summary=container.querySelector('[data-checkout-summary]'),rows=container.querySelector('[data-quote-rows]'),title=container.querySelector('[data-checkout-title]'),next=container.querySelector('[data-next-step]'),progress=container.querySelector('[data-checkout-progress]'),technical=container.querySelector('[data-technical]'),myIslands=container.querySelector('[data-my-islands]');
 myIslands.onclick=()=>document.querySelector('nav [data-page="collection"]')?.click();
 const money=(n,a)=>formatUnits(n,a.decimals)+' '+a.label;
 function showQuote(s,p,signed){
  const entries=[['Base price',money(s.basePrice,s.asset)],...(!config.usdcMint?[['Staked BaseFriend Keys',signed?String(signed.message.stakedKeys)+' · verified':'Full price selected'],['You save',money(s.basePrice-p.price,s.asset)]]:[]),['You pay',money(p.price,s.asset)],['Network fee','ETH gas shown in wallet']];
  if(s.fee>0n)entries.push(['Randomness fee',formatUnits(s.fee,18)+' ETH']);
  rows.replaceChildren();for(const [label,value] of entries){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=value;rows.append(dt,dd);}
  title.textContent='Review your purchase';summary.hidden=false;technical.hidden=false;technical.querySelector('[data-technical-text]').textContent=flexibleReviewText(s,p,signed);
  progress.textContent=p.action==='mint'?'Price checked · Approval ready · Next: mint':'Price checked · Next: '+(p.action==='reset'?'reset old approval':'approve tokens')+' · Mint follows';
  next.textContent=p.action==='mint'?'Confirm mint to purchase.':p.action==='approve'?'Approval permits the payment. It does NOT buy an NFT. After approval, your wallet will ask you to confirm mint automatically if the reviewed price is unchanged.':'Reset the old allowance before approving the new amount.';
 }
 function markAllowance(action,wallet,selection=JSON.stringify(getSelection())){
  if(getWallet().address?.toLowerCase()!==wallet.address?.toLowerCase()||getWallet().provider!==wallet.provider||selection!==JSON.stringify(getSelection()))return;
  completed=null;continuation={account:wallet.address,provider:wallet.provider,selection,action};
  progress.textContent=action==='reset'?'Old approval reset · Next: review new approval':'Approval complete · NFT NOT minted · Next: mint';
  status.textContent=action==='reset'?'Old allowance reset. Continue to review the new allowance.':'Token approval confirmed. You have NOT purchased an NFT. Tap Continue to mint (fresh price check; no payment yet).';
 }
 function markPurchase(result,wallet){
  if(getWallet().address?.toLowerCase()!==wallet.address?.toLowerCase()||getWallet().provider!==wallet.provider)return;
  completed={result,wallet};continuation=null;summary.hidden=true;progress.textContent=result.kind==='mint'?'Last mint complete · NFT received':'Payment complete · Next: reveal and receive';
  status.textContent=result.kind==='mint'?'Mint confirmed! Your NFT is now in your wallet.':'Payment confirmed. Follow discovery progress below. Do not pay again.';
  myIslands.hidden=result.kind!=='mint';
 }
 function pendingRecord(){try{const a=getWallet().address;return a?JSON.parse(localStorage.getItem(flexiblePendingKey(config.collection,a))||'null'):null;}catch{return null;}}
 const invalidate=()=>{sequence++;reviewed=null;submit.hidden=true;atomicSubmit.hidden=true;status.textContent='';summary.hidden=true;technical.hidden=true;myIslands.hidden=true;progress.textContent='1 · Review price → 2 · Approve if needed → 3 · Mint';};
 const refresh=()=>{
  const a=getAvailability?.(),s=getSelection();
  const closed=getAvailability&&(!a?.open||(s.mode!=='direct'&&!a.randomOpen));
  const sharedQueueBlocked=s.mode!=='direct'&&a?.open&&a.randomOpen&&a.randomQueueBlocked===true;
  const missing=s.mode==='direct'&&!s.editionId||s.mode==='regional'&&!s.regionLabel;
  if(continuation&&(continuation.account!==getWallet().address||continuation.provider!==getWallet().provider||continuation.selection!==JSON.stringify(s)))continuation=null;
  const record=pendingRecord(),account=getWallet().address;
  const approval=record&&['approve','reset'].includes(record.action),unknownApproval=approval&&record.state==='unknown'&&!record.hash;
  pendingHelp.hidden=!record;hashLabel.hidden=checkHash.hidden=!unknownApproval;checkHash.disabled=busy;
  const contextKey=JSON.stringify([account,record]);if(historyContext!==contextKey){historyContext=contextKey;historyChecked.checked=false;hashInput.value='';}
  noHash.hidden=!hashlessApprovalAsset(record,config.assets);reviewApproval.disabled=busy||noHash.hidden||!historyChecked.checked;historyChecked.disabled=busy;
  if(record){pendingInfo.textContent='Previous '+(approval?'token approval':record.action==='mint'?'mint payment':'wallet operation')+' · '+(record.hash?'transaction hash available':'wallet returned no transaction hash')+(record.rpcCode!=null?' · RPC '+record.rpcCode:'')+'. '+(unknownApproval?'Find the original approval transaction in wallet history and paste its hash here. If no transaction exists, do not guess a hash.':'Check the original transaction before retrying.');if(/^0x[0-9a-f]{40}$/i.test(account||''))history.href='https://basescan.org/address/'+account;}
  recover.hidden=!record||!['approve','reset'].includes(record.action)||!/^0x[0-9a-f]{64}$/i.test(record.hash||'');recover.disabled=busy;atomicCheck.hidden=record?.action!=='atomic-checkout';atomicCheck.disabled=busy;
  button.className=reviewed?'outline':'primary';
  button.disabled=busy||!!closed||!!missing||!canCheckout||!!record||!getPaymentReady();
  button.textContent=record?(recover.hidden?'Previous transaction unresolved':'Checking previous approval…'):closed?(a?'Mint not open yet':'Checking availability…'):!getPaymentReady()?'Payment temporarily unavailable':missing?(s.mode==='direct'?'Choose an island':'Choose a region'):sharedQueueBlocked?'Shared queue blocked · recheck availability':reviewed?'Review price again':continuation?(continuation.action==='reset'?'Continue to approval':'Continue to mint'):!getWallet().address?'Connect wallet to mint':'Review price & mint';
 };
 const changed=()=>{invalidate();refresh();if(completed){if(completed.wallet.address?.toLowerCase()===getWallet().address?.toLowerCase()&&completed.wallet.provider===getWallet().provider)markPurchase(completed.result,completed.wallet);else completed=null;}else if(continuation&&!button.disabled)markAllowance(continuation.action,getWallet());const account=getWallet().address;try{const raw=account?localStorage.getItem(flexiblePendingKey(config.collection,account)):null;const pending=raw?JSON.parse(raw):null;if(/^0x[0-9a-f]{64}$/i.test(pending?.hash||''))showHash(pending.hash);}catch{}};
 document.addEventListener('islands-mint-selection-changed',changed);
 document.addEventListener('islands-wallet-changed',changed);
 document.addEventListener('islands-mint-availability-changed',changed);
 const showHash=hash=>{txLink.href='https://basescan.org/tx/'+hash;txLink.hidden=false;};
 const lock=value=>{busy=value;select.disabled=submit.disabled=atomicSubmit.disabled=value;full.disabled=value||fullOnly;refresh();};
 select.onchange=full.onchange=()=>{continuation=null;completed=null;invalidate();refresh();};
 button.onclick=async()=>{
  if(busy||button.disabled)return;completed=null;invalidate();
  const selectionPreview=getSelection();
  if(directOnly&&selectionPreview.mode!=='direct'){status.textContent='Random mint is not enabled yet. You can explore all modes.';return;}
  if(selectionPreview.mode==='direct'&&!selectionPreview.editionId){status.textContent='Choose an island and orientation first.';return;}
  if(selectionPreview.mode==='regional'&&!selectionPreview.regionLabel){status.textContent='Choose a region first.';return;}
  const wallet=getWallet();if(!wallet.provider||!wallet.address){onConnect?.();return;}
  const ticket=++sequence,selectionInput=getSelection(),paymentToken=select.value,useFull=fullOnly||full.checked;
  lock(true);status.textContent='Reading Base…';
  try{
   const selection=normalizeSelection(selectionInput);
   // A price review can request a network change, but never a payment or approval.
   // Preserve the exact wallet and selection through the asynchronous prompt.
   const reviewWallet=()=>{
    if(ticket!==sequence||JSON.stringify(getSelection())!==JSON.stringify(selectionInput)||select.value!==paymentToken||(fullOnly||full.checked)!==useFull)throw Error('Selection or wallet changed. Review again.');
    return getWallet();
   };
   await ensureBase(args=>wallet.provider.request(args),message=>{status.textContent=message;});
   await assertFlexibleWallet(wallet,reviewWallet);
   status.textContent='Reading Base…';
   const request={config,account:wallet.address,selection,paymentToken};
   let s=await readFlexibleSnapshot(client,request),signed=null,payload=null;
   if(!useFull){
    const body={action:'flexible-quote',payer:wallet.address,recipient:wallet.address,paymentToken,mode:selection.mode,...(selection.mode==='direct'?{tokenId:String(selection.tokenId)}:{region:selection.region})};
    const response=await fetch('/api/staking-quote',{method:'POST',headers:{'content-type':'application/json'},cache:'no-store',body:JSON.stringify(body),signal:AbortSignal.timeout(60000)});
    if(!response.ok)throw Error('Verified discount unavailable. Retry or explicitly select full price.');
    payload=await response.json();s=await readFlexibleSnapshot(client,request);signed=await validateFlexibleBrowserQuote(payload,s);
   }
   const p=planFlexibleCheckout(s,signed);
   await assertFlexibleWallet(wallet,reviewWallet);
   if(ticket!==sequence||getWallet().address?.toLowerCase()!==wallet.address.toLowerCase()||getWallet().provider!==wallet.provider||JSON.stringify(getSelection())!==JSON.stringify(selectionInput))throw Error('Selection or wallet changed. Review again.');
   showQuote(s,p,signed);status.textContent='Price checked. Review the amount and next step above.';
   if(canCheckout){
    const pending=localStorage.getItem(flexiblePendingKey(config.collection,wallet.address));
    if(pending){const record=JSON.parse(pending);if(/^0x[0-9a-f]{64}$/i.test(record.hash||''))showHash(record.hash);throw Error('Previous transaction unresolved. Check wallet and BaseScan before retrying.');}
    reviewed={wallet,selection,selectionInput,paymentToken,useFull,p,payload,fee:s.fee,metadataHash:s.metadataHash,reviewedAt:Date.now()};submit.textContent=({mint:'Mint my island · '+money(p.price,s.asset),approve:'Approve & Mint · '+money(p.price,s.asset),reset:'Reset old approval'}[p.action]);submit.hidden=false;
    if(atomicPreview&&useFull&&p.action==='approve'&&await supportsAtomicRecovery(wallet)&&ticket===sequence&&getWallet().provider===wallet.provider&&getWallet().address?.toLowerCase()===wallet.address.toLowerCase()){
     reviewed.atomic=planAtomicCheckout(s);atomicSubmit.hidden=false;
    }
   }else status.textContent+=' Review only — transactions disabled.';
  }catch(e){if(ticket===sequence)status.textContent=e.shortMessage||e.message||'Checkout unavailable.';}
  finally{lock(false);}
 };
 container.querySelector('[data-release-note]').textContent=canCheckout&&(config.ownerAllModes||config.ownerDirectOnly)?'Not externally audited. Confirm each transaction in your wallet.':'Confirm each transaction in your wallet.';
 async function verifyApproval(suppliedHash){if(busy||(recover.hidden&&!suppliedHash))return;approvalCheckAt=Date.now();invalidate();lock(true);const wallet=getWallet(),action=pendingRecord()?.action,selection=JSON.stringify(getSelection());status.textContent='Checking approval on two Base RPCs. No new transaction.';try{await recoverSubmittedApproval({clients:receiptClients,config,wallet,getWallet,storage:localStorage,locks:navigator.locks,suppliedHash});if(getWallet().address?.toLowerCase()===wallet.address.toLowerCase()&&getWallet().provider===wallet.provider){hashInput.value='';markAllowance(action,wallet,selection);}}catch(e){if(getWallet().address?.toLowerCase()===wallet.address.toLowerCase()&&getWallet().provider===wallet.provider)status.textContent=(e.shortMessage||e.message)+' · Automatic recheck while this page is open. Do not approve again.';}finally{lock(false);}}
 recover.onclick=()=>verifyApproval();
 checkHash.onclick=()=>{const h=hashInput.value.trim();if(!/^0x[0-9a-f]{64}$/i.test(h)){status.textContent='Enter the original transaction hash (0x followed by 64 hex digits).';return;}void verifyApproval(h);};
 historyChecked.onchange=refresh;
 reviewApproval.onclick=async()=>{
  if(busy||reviewApproval.disabled||!historyChecked.checked)return;
  const wallet=getWallet();invalidate();lock(true);status.textContent='Checking current token allowance on two Base RPCs. No wallet transaction.';
  try{
   const result=await reviewHashlessApproval({clients:receiptClients,config,wallet,getWallet,storage:localStorage,locks:navigator.locks,historyChecked:historyChecked.checked});
   if(getWallet().address?.toLowerCase()!==wallet.address.toLowerCase()||getWallet().provider!==wallet.provider)return;
   continuation=null;completed=null;hashInput.value='';txLink.hidden=true;
   progress.textContent='Allowance checked · Review current price before mint';
   status.textContent='Current allowance: '+money(result.amount,result.asset)+'. Old approval request released, not confirmed or cancelled. No purchase was submitted by this action. Review price & mint to continue.';
  }catch(e){if(getWallet().address?.toLowerCase()===wallet.address.toLowerCase()&&getWallet().provider===wallet.provider)status.textContent=e.shortMessage||e.message;}
  finally{lock(false);}
 };
 setInterval(()=>{if(!document.hidden&&!container.closest('.page')?.hidden&&!busy&&!recover.hidden&&Date.now()-approvalCheckAt>=15000)void verifyApproval();},5000);
 async function checkCombined(){
  if(busy)return;const w=getWallet();invalidate();lock(true);status.textContent='Checking original combined checkout. No new payment.';
  try{
   const result=await checkAtomicCheckout({client,config,wallet:w,getWallet,storage:localStorage,locks:navigator.locks});
   if(getWallet().address?.toLowerCase()!==w.address.toLowerCase()||getWallet().provider!==w.provider)return;
   if(result.kind==='pending'){status.textContent='Combined checkout pending. Do not pay again.';return;}
   showHash(result.hash);
   markPurchase(result,w);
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
  const r=reviewed;invalidate();lock(true);const flowTicket=sequence;
  try{
   const context=()=>{if(Date.now()-r.reviewedAt>90000||select.value!==r.paymentToken||full.checked!==r.useFull||JSON.stringify(getSelection())!==JSON.stringify(r.selectionInput))throw Error('Selection or price review expired. Review again.');};
   context();
   const result=await executeFlexiblePlan({client,receiptClients,config,wallet:r.wallet,getWallet:()=>{context();return getWallet();},selection:r.selection,paymentToken:r.paymentToken,reviewed:r.p,payload:r.payload,storage:localStorage,locks:navigator.locks,onStatus:message=>{status.textContent=message;},onHash:showHash});
   let finalResult=result;
   if(result.kind==='allowance'){
    markAllowance(r.p.action,r.wallet,JSON.stringify(r.selectionInput));
    // Only the explicit Approve & Mint click authorizes this in-page continuation.
    // Recovered approvals, cancelled prompts and allowance resets never trigger it.
    if(r.p.action==='approve'){
     const sameFlow=()=>{const w=getWallet();if(flowTicket!==sequence||w.provider!==r.wallet.provider||w.address?.toLowerCase()!==r.wallet.address.toLowerCase()||JSON.stringify(getSelection())!==JSON.stringify(r.selectionInput)||select.value!==r.paymentToken||full.checked!==r.useFull||document.hidden||container.closest('.page')?.hidden||pendingRecord()||Date.now()-r.reviewedAt>180000)throw Error('Checkout changed or paused. Continue to mint manually.');return w;};
     try{
      sameFlow();status.textContent='Approval confirmed. Checking the same mint price before opening your wallet again…';
      const request={config,account:r.wallet.address,selection:r.selection,paymentToken:r.paymentToken};
      let fresh=await readFlexibleSnapshot(client,request),payload=null,signed=null;
      if(!r.useFull){
       const body={action:'flexible-quote',payer:r.wallet.address,recipient:r.wallet.address,paymentToken:r.paymentToken,mode:r.selection.mode,...(r.selection.mode==='direct'?{tokenId:String(r.selection.tokenId)}:{region:r.selection.region})};
       const response=await fetch('/api/staking-quote',{method:'POST',headers:{'content-type':'application/json'},cache:'no-store',body:JSON.stringify(body),signal:AbortSignal.timeout(60000)});
       if(!response.ok)throw Error('Fresh verified discount unavailable. Review again.');
       payload=await response.json();fresh=await readFlexibleSnapshot(client,request);signed=await validateFlexibleBrowserQuote(payload,fresh);
      }
      const mintPlan=planFlexibleCheckout(fresh,signed);
      assertMintContinuation(r,mintPlan,fresh);sameFlow();
      progress.textContent='Approval complete · Confirm mint in your wallet';
      status.textContent='Approval complete. Confirm the purchase in your wallet. No second approval needed.';
      finalResult=await executeFlexiblePlan({client,receiptClients,config,wallet:r.wallet,getWallet:sameFlow,selection:r.selection,paymentToken:r.paymentToken,reviewed:mintPlan,payload,storage:localStorage,locks:navigator.locks,onStatus:message=>{status.textContent=message;},onHash:showHash});
     }catch(e){status.textContent='Approval confirmed; mint not confirmed. '+(e.shortMessage||e.message)+' Check wallet and transaction status before continuing.';return;}
    }
   }
   if(finalResult.kind!=='allowance')markPurchase(finalResult,r.wallet);
   if(finalResult.kind==='mint')document.dispatchEvent(new Event('islands-mint-confirmed'));
   if(finalResult.kind==='draw')document.dispatchEvent(new CustomEvent('islands-random-request',{detail:{account:r.wallet.address,id:String(finalResult.drawId)}}));
  }catch(e){status.textContent=(e.shortMessage||e.message||'Transaction not confirmed.')+' Check your wallet before retrying.';}
  finally{lock(false);}
 };
}
