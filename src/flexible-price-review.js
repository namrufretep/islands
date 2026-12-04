import {flexiblePriceAtoms} from './flexible-checkout.js';
import {formatUnits} from 'viem';
export const DEFAULT_PRICE_DRAFT=Object.freeze({discovery:'350000',expedition:'600000',destination:'1000000'});
export function reviewPriceDraft(draft){
 const amounts=Object.fromEntries(Object.keys(DEFAULT_PRICE_DRAFT).map(k=>[k,flexiblePriceAtoms(draft[k],18)]));
 return Object.fromEntries(Object.entries(amounts).map(([k,v])=>[k,{full:formatUnits(v,18),discounted:formatUnits(v*7500n/10000n,18),atoms:v.toString()}]));
}
// Candidate-only, local review. No wallet access, storage, approval, signing or broadcasting.
export function mountFlexiblePriceReview(root){
 if(!root)return ()=>{};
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
