import {createPublicClient,http} from 'viem';
import {base} from 'viem/chains';
import {MAINNET_RPC} from './launch-config.js';
import {normalizeSelection} from './key-checkout.js';
import {readFlexibleSnapshot,validateFlexibleBrowserQuote,planFlexibleCheckout,flexibleReviewText} from './flexible-browser-checkout.js';

export function mountFlexibleCheckoutReview({container,config,getWallet,getSelection,onConnect}){
 if(!container||!config)return;
 const client=createPublicClient({chain:base,transport:http(MAINNET_RPC,{retryCount:1})});
 container.hidden=false;
 container.innerHTML='<h3>Flexible mint · checkout review</h3><p>Read-only review. No wallet approval or payment will be requested.</p><label>Payment asset <select aria-label="Payment asset"></select></label><label><input type="checkbox"> Use full price instead of a staking quote</label><button type="button" class="outline">Review exact price</button><p role="status" aria-live="polite"></p>';
 const select=container.querySelector('select'),full=container.querySelector('input'),button=container.querySelector('button'),status=container.querySelector('[role=status]');
 for(const a of config.assets){const option=document.createElement('option');option.value=a.address;option.textContent=a.label;select.append(option);}
 let sequence=0;
 const invalidate=()=>{sequence++;status.textContent='Review a fresh price.';};
 select.onchange=full.onchange=invalidate;
 button.onclick=async()=>{
  const wallet=getWallet();if(!wallet.provider||!wallet.address){onConnect?.();return;}
  const ticket=++sequence,selectionInput=getSelection(),paymentToken=select.value,useFull=full.checked;
  button.disabled=select.disabled=full.disabled=true;status.textContent='Reading Base…';
  try{
   const selection=normalizeSelection(selectionInput);
   const request={config,account:wallet.address,selection,paymentToken};
   let s=await readFlexibleSnapshot(client,request),signed=null;
   if(!useFull){
    const body={action:'flexible-quote',payer:wallet.address,recipient:wallet.address,paymentToken,mode:selection.mode,...(selection.mode==='direct'?{tokenId:String(selection.tokenId)}:{region:selection.region})};
    const response=await fetch('/api/staking-quote',{method:'POST',headers:{'content-type':'application/json'},cache:'no-store',body:JSON.stringify(body),signal:AbortSignal.timeout(60000)});
    if(!response.ok)throw Error('Verified discount unavailable. Retry or explicitly select full price.');
    const payload=await response.json();s=await readFlexibleSnapshot(client,request);signed=await validateFlexibleBrowserQuote(payload,s);
   }
   const p=planFlexibleCheckout(s,signed);
   if(ticket!==sequence||getWallet().address?.toLowerCase()!==wallet.address.toLowerCase()||getWallet().provider!==wallet.provider||JSON.stringify(getSelection())!==JSON.stringify(selectionInput))throw Error('Selection or wallet changed. Review again.');
   status.textContent=flexibleReviewText(s,p,signed)+' Next step: '+({mint:'exact allowance already present; review mint',approve:'approve exact amount',reset:'reset previous nonmatching allowance to zero'}[p.action])+'. Review only — transactions disabled.';
  }catch(e){if(ticket===sequence)status.textContent=e.shortMessage||e.message||'Checkout unavailable.';}
  finally{button.disabled=select.disabled=full.disabled=false;}
 };
}
