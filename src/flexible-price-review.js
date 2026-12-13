import {flexiblePriceAtoms} from './flexible-checkout.js';
import {formatUnits} from 'viem';
export const DEFAULT_PRICE_DRAFT=Object.freeze({discovery:'350000',expedition:'600000',destination:'1000000'});
export function reviewPriceDraft(draft){
 const amounts=Object.fromEntries(Object.keys(DEFAULT_PRICE_DRAFT).map(k=>[k,flexiblePriceAtoms(draft[k],18)]));
 return Object.fromEntries(Object.entries(amounts).map(([k,v])=>[k,{full:formatUnits(v,18),discounted:formatUnits(v*7500n/10000n,18),atoms:v.toString()}]));
}
// Candidate-only, local review. No wallet access, storage, approval, signing or broadcasting.
export function mountFlexiblePriceReview(root,{usdc=false}={}){
 if(!root)return ()=>{};
 if(usdc){
  root.innerHTML='<h3>USDC mint prices · administrator review</h3><p>Initial planned prices: Discovery 0.07 USDC · Expedition 0.13 USDC · Destination 0.19 USDC. Live prices are read from Base by Mint controls. The BaseFriend discount verifier is being paused. No transaction will be requested by this panel.</p><small>Changing prices requires an explicit owner transaction on the existing collection. Previously paid requests retain their original price and payment token.</small>';
  return ()=>{};
 }
 root.innerHTML='<h3>Mint prices · new contract</h3><p>Administrator draft. These settings are NOT active and cannot change the old contract.</p><div class="tokens"><strong>KEY</strong><span>CHEERS · pending verification</span><span>Third token · optional</span></div><form><label>Discovery · KEY<input name="discovery" inputmode="decimal" autocomplete="off"></label><label>Expedition · KEY<input name="expedition" inputmode="decimal" autocomplete="off"></label><label>Destination · KEY<input name="destination" inputmode="decimal" autocomplete="off"></label><button class="outline" type="submit">Review draft prices</button></form><p data-result aria-live="polite"></p><small>Once the new contract is verified and deployed, price changes will require an explicit transaction from the creator wallet. Already paid random mints keep their original price.</small>';
 const form=root.querySelector('form'),result=root.querySelector('[data-result]');
 const clear=()=>{for(const [k,v] of Object.entries(DEFAULT_PRICE_DRAFT))form.elements.namedItem(k).value=v;result.textContent='No transaction will be requested.';};
 form.addEventListener('submit',e=>{e.preventDefault();try{
  const draft=Object.fromEntries(Object.keys(DEFAULT_PRICE_DRAFT).map(k=>[k,form.elements.namedItem(k).value]));
  const review=reviewPriceDraft(draft);
  result.textContent=Object.entries(review).map(([k,v])=>k+': '+v.full+' KEY · 25% discount: '+v.discounted+' KEY').join(' | ')+' · draft only; not saved onchain.';
 }catch(e){result.textContent=e.message;}});
 clear();return clear;
}
