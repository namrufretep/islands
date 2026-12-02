import {ensureBase} from './base-network.js';
import {mountWishlistModeration} from './wishlist-moderation-view.js';
import {normalizeWish,wishlistMessage} from './wishlist.js';
const el=(doc,tag,text)=>{const n=doc.createElement(tag);if(text)n.textContent=text;return n;};
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const messageHex=text=>'0x'+hex(new TextEncoder().encode(text));
export function mountWishlist(parent,{getWallet,connect}){
 const doc=parent.ownerDocument,panel=el(doc,'article');panel.className='panel';panel.id='islandWishlist';
 const heading=el(doc,'h2','Most Wanted Islands'),intro=el(doc,'p','Request an island or vote for your favorite. No payment or gas is required; new names are reviewed before appearing.');
 const status=el(doc,'p');status.setAttribute('role','status');
 const list=el(doc,'div'),form=el(doc,'form'),name=el(doc,'input'),country=el(doc,'input');
 name.required=country.required=true;name.maxLength=country.maxLength=100;name.placeholder='Island name';name.setAttribute('aria-label','Island name');country.placeholder='Country or territory';country.setAttribute('aria-label','Country or territory');
 const submit=el(doc,'button','Request an Island');submit.type='submit';submit.className='outline';
 const refresh=el(doc,'button','Refresh wishlist');refresh.type='button';refresh.className='outline';
 const withdraw=el(doc,'button','Withdraw my vote');withdraw.type='button';withdraw.className='outline';
 form.append(name,country,submit,withdraw);panel.append(heading,intro,form,refresh,status,list);parent.insertBefore(panel,parent.querySelector('#indexList'));
 let available=false,busy=false;
 const setEnabled=()=>{submit.disabled=withdraw.disabled=!available||busy;for(const b of list.querySelectorAll('button'))b.disabled=!available||busy;};
 async function load(){
  refresh.disabled=true;
  try{
   const r=await fetch('/api/wishlist',{cache:'no-store'});if(!r.ok)throw Error(r.status===503?'Wishlist is not open yet.':'Wishlist temporarily unavailable.');
   const data=await r.json();if(!Array.isArray(data.items))throw Error('Wishlist unavailable.');
   list.replaceChildren();available=true;
   if(!data.items.length)list.append(el(doc,'p','No approved island wishes yet.'));
   for(const item of data.items){
    const row=el(doc,'div');row.className='panel';
    row.append(el(doc,'strong',item.name+' · '+item.country),el(doc,'p',String(item.votes)+' wallet votes · '+(item.artwork_id?'Artwork exists':'Artwork not confirmed')));
    const vote=el(doc,'button','Vote'),remove=el(doc,'button','Withdraw vote');for(const b of [vote,remove]){b.type='button';b.className='outline';}
    vote.onclick=()=>write('vote',item.name,item.country);remove.onclick=()=>write('withdraw',item.name,item.country);
    row.append(vote,remove);list.append(row);
   }
   status.textContent='';
  }catch(e){available=false;list.replaceChildren();status.textContent=e.message||'Wishlist unavailable.';}
  finally{refresh.disabled=false;setEnabled();}
 }
 async function write(action,island,territory){
  if(!available||busy)return;
  const {address,provider}=getWallet();if(!address||!provider){status.textContent='Connect your wallet first, then submit again.';connect();return;}
  busy=true;setEnabled();status.textContent='Confirm the wishlist signature in your wallet. No transaction.';
  try{
   await ensureBase(request=>provider.request(request),message=>{status.textContent=message;});
   if(getWallet().address?.toLowerCase()!==address.toLowerCase()||getWallet().provider!==provider)throw Error('Wallet changed; submit again.');
   status.textContent='Confirm the wishlist signature in your wallet. No transaction.';
   const payload=normalizeWish({action,wallet:address,nonce:hex(crypto.getRandomValues(new Uint8Array(16))),issuedAt:Date.now(),name:island,country:territory});
   const signature=await provider.request({method:'personal_sign',params:[messageHex(wishlistMessage(payload,doc.location.hostname)),address]});
   if(getWallet().address?.toLowerCase()!==payload.wallet||getWallet().provider!==provider)throw Error('Wallet changed; submit again.');
   const r=await fetch('/api/wishlist',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,signature})});
   const data=await r.json();if(!r.ok)throw Error(data.error||'Request not accepted.');
   await load();
   status.textContent=data.result==='pending_review'?'Request received for geographic review.':data.result==='withdrawn'?'Vote withdrawn.':'Vote recorded.';
  }catch(e){status.textContent=e?.message||'Request not completed.';}
  finally{busy=false;setEnabled();}
 }
 form.onsubmit=e=>{e.preventDefault();void write('request',name.value,country.value);};
 withdraw.onclick=()=>{if(form.reportValidity())void write('withdraw',name.value,country.value);};
 refresh.onclick=load;mountWishlistModeration(panel,{getWallet,onUpdated:load});setEnabled();void load();
}
