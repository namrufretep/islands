import {createPublicClient,http} from 'viem';
import {base} from 'viem/chains';
import {MAINNET_RPC} from './launch-config.js';
import {normalizeSelection} from './key-checkout.js';
import {executeFlexiblePlan,flexiblePendingKey} from './flexible-transactions.js';
import {readFlexibleSnapshot,validateFlexibleBrowserQuote,planFlexibleCheckout,flexibleReviewText} from './flexible-browser-checkout.js';

export function mountFlexibleCheckoutReview({container,config,getWallet,getSelection,onConnect}){
 if(!container||!config)return;
 const client=createPublicClient({chain:base,transport:http(MAINNET_RPC,{retryCount:1})});
 container.hidden=false;
 container.innerHTML='<h3>Flexible mint · checkout review</h3><p>Read-only review. No wallet approval or payment will be requested.</p><label>Payment asset <select aria-label="Payment asset"></select></label><label style="display:flex;align-items:center;gap:10px"><input type="checkbox" style="width:20px;height:20px;padding:0;flex:none"> <span>Use full price (no staking discount)</span></label><button type="button" class="outline">Review exact price</button><button type="button" class="primary" data-submit hidden>Confirm in wallet</button><a data-tx hidden target="_blank" rel="noopener noreferrer">View Base transaction</a><p role="status" aria-live="polite"></p>';
 if(config.authorization==='owner-operated-read-only'){
  container.innerHTML='<h3>Flexible mint · production verification</h3><p>Owner-operated release preparation. No external audit. Mint and discount signing are not enabled. The live catalog below reads the verified deployed contract; no payments or wallet approvals are requested.</p>';
  return;
 }
 const select=container.querySelector('select'),full=container.querySelector('input'),button=container.querySelector('button'),status=container.querySelector('[role=status]');
 const directOnly=config.ownerDirectOnly===true,fullOnly=directOnly||(config.ownerAllModes===true&&!config.ownerQuotes),canCheckout=config.transactions||config.checkoutTransactions;
 full.checked=fullOnly;full.disabled=fullOnly;
 for(const a of config.assets){const option=document.createElement('option');option.value=a.address;option.textContent=a.label;select.append(option);}
 const submit=container.querySelector('[data-submit]'),txLink=container.querySelector('[data-tx]');
 let sequence=0,reviewed=null,busy=false;
 const invalidate=()=>{sequence++;reviewed=null;submit.hidden=true;status.textContent='Review a fresh price.';};
 const showHash=hash=>{txLink.href='https://basescan.org/tx/'+hash;txLink.hidden=false;};
 const lock=value=>{busy=value;button.disabled=select.disabled=submit.disabled=value;full.disabled=value||fullOnly;};
 select.onchange=full.onchange=invalidate;
 button.onclick=async()=>{
  if(busy)return;invalidate();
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
   }else status.textContent+=' Review only — transactions disabled.';
  }catch(e){if(ticket===sequence)status.textContent=e.shortMessage||e.message||'Checkout unavailable.';}
  finally{lock(false);}
 };
 if(canCheckout)container.querySelector('p').textContent=directOnly?'Initial owner-operated release, no external audit. Destination only, full price in $KEY. Random mint and staking discounts remain closed. Confirm each transaction separately.':config.ownerAllModes?(config.ownerQuotes?'Owner-operated release, no external audit. All three modes support verified staking quotes or explicitly selected full price in $KEY.':'Owner-operated release, no external audit. All three modes use full price in $KEY until verified discounts are enabled.')+' Random requests require allocation and claim; recovery is available. Confirm each transaction separately.':'Review exact price, token and network fees. A separate wallet confirmation is required for every transaction.';
 submit.onclick=async()=>{
  if(busy||!reviewed||!canCheckout)return;
  const r=reviewed;invalidate();lock(true);
  try{
   const context=()=>{if(Date.now()-r.reviewedAt>90000||select.value!==r.paymentToken||full.checked!==r.useFull||JSON.stringify(getSelection())!==JSON.stringify(r.selectionInput))throw Error('Selection or price review expired. Review again.');};
   context();
   const result=await executeFlexiblePlan({client,config,wallet:r.wallet,getWallet:()=>{context();return getWallet();},selection:r.selection,paymentToken:r.paymentToken,reviewed:r.p,payload:r.payload,storage:localStorage,locks:navigator.locks,onStatus:message=>{status.textContent=message;},onHash:showHash});
   status.textContent=result.kind==='mint'?'Mint confirmed · NFT #'+result.tokenId:result.kind==='draw'?'Random request #'+result.drawId+' confirmed; allocation is not yet a mint.':'Allowance confirmed. Review a new quote before minting.';
  }catch(e){status.textContent=(e.shortMessage||e.message||'Transaction not confirmed.')+' Check your wallet before retrying.';}
  finally{lock(false);}
 };
}
