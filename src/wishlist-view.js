import {mapReference} from './wish-map.js';
import {validateWishlistLogin} from './wishlist-login.js';
import {ensureBase} from './base-network.js';
import {mountWishlistModeration} from './wishlist-moderation-view.js';
import {normalizeWish,normalizeWishText} from './wishlist.js';
const el=(doc,tag,text)=>{const n=doc.createElement(tag);if(text)n.textContent=text;return n;};
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const messageHex=text=>'0x'+hex(new TextEncoder().encode(text));
export function mountWishlist(parent,{getWallet,connect,onItems=()=>{},findIsland=()=>{}}){
 const doc=parent.ownerDocument,panel=el(doc,'article');panel.className='panel';panel.id='islandWishlist';
 const heading=el(doc,'h2','Most Wanted Islands'),intro=el(doc,'p','One vote per wallet per island. Sign in for free to request, vote or withdraw. Requests are public immediately and count as your vote. Voting does not reserve an artwork.');
 const status=el(doc,'p');status.setAttribute('role','status');
 const list=el(doc,'div'),form=el(doc,'form'),name=el(doc,'input'),country=el(doc,'input');
 name.required=country.required=true;name.maxLength=country.maxLength=100;name.placeholder='Island name';name.setAttribute('aria-label','Island name');country.placeholder='Country or territory';country.setAttribute('aria-label','Country or territory');
 const submit=el(doc,'button','Request an Island');submit.type='submit';submit.className='outline';
 const refresh=el(doc,'button','Refresh wishlist');refresh.type='button';refresh.className='outline';
 const signout=el(doc,'button','Sign out of wishlist');signout.type='button';signout.className='outline';
 const withdraw=el(doc,'button','Withdraw my vote');withdraw.type='button';withdraw.className='outline';
 const find=el(doc,'button','Find an island in the Index →');find.className='primary';find.type='button';
 find.onclick=()=>findIsland(name.value.trim());
 const manual=el(doc,'details');manual.className='wish-manual';
 const map=el(doc,'input');map.type='url';map.placeholder='Google Maps link (optional, public)';map.setAttribute('aria-label',map.placeholder);map.maxLength=1024;map.hidden=true;
 const badges=new Map();
 function markMissing(matched,ambiguous,places){
  for(const [item,badge] of badges){
   badge.textContent=ambiguous?.has(item)?'Requested · Location unspecified':matched.has(item)?'Requested':'Requested · Not in Index';
   if(places?.has(item)){
    let detail=badge.parentElement?.querySelector('.wish-place');
    if(!detail){detail=el(doc,'small');detail.className='wish-place';detail.style.display='block';badge.parentElement?.append(detail);}
    detail.textContent=places.get(item);
   }
  }
 }
 form.append(name,country,map,submit,withdraw);
 manual.append(el(doc,'summary','Can’t find your island? Suggest a missing island'),form);
 panel.append(heading,intro,find,manual,refresh,signout,status,list);parent.append(panel);
 let available=false,busy=false,walletRevision=0,logoutPending=Promise.resolve(),logoutRequired=false;
 const logout=()=>{
  logoutRequired=true;
  const revision=walletRevision;
  const work=logoutPending.catch(()=>{}).then(async()=>{
   const r=await fetch('/api/wishlist',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({auth:'logout'}),credentials:'same-origin'});
   if(!r.ok)throw Error('Could not sign out. Session expires automatically.');
   if(revision===walletRevision)logoutRequired=false;
  });
  logoutPending=work;return work;
 };
 doc.addEventListener('islands-wallet-changed',e=>{
  const {previousAddress,address,reason,providerChanged}=e.detail||{};
  if(reason==='manual-disconnect'||providerChanged||(previousAddress&&previousAddress.toLowerCase()!==address?.toLowerCase())){
   walletRevision++;void logout().catch(()=>{status.textContent='Wallet disconnected or changed; previous wishlist session could not be revoked. It expires automatically.';});
  }
 });
 const setEnabled=()=>{submit.disabled=withdraw.disabled=!available||busy;signout.disabled=busy;refresh.disabled=busy;for(const b of list.querySelectorAll('button'))b.disabled=!available||busy;};
 async function load(){
  refresh.disabled=true;
  try{
   const r=await fetch('/api/wishlist',{cache:'no-store'});if(!r.ok)throw Error(r.status===503?'Wishlist is not open yet.':'Wishlist temporarily unavailable.');
   const data=await r.json();if(!Array.isArray(data.items))throw Error('Wishlist unavailable.');
   list.replaceChildren();badges.clear();available=true;map.hidden=!data.maps;map.disabled=!data.maps;
   if(!data.items.length)list.append(el(doc,'p','No island wishes yet.'));
   for(const item of [...data.items].sort((a,b)=>Number(b.votes)-Number(a.votes)||a.name.localeCompare(b.name))){
    const row=el(doc,'div');row.className='panel';
    const title=el(doc,'strong',item.name+' · '+item.country);
    if(!item.artwork_id){
     const badge=el(doc,'span','Requested');
     badge.style.cssText='display:inline-block;margin-inline-start:.55em;padding:.1em .45em;border:1px solid currentColor;font-size:.8em;white-space:nowrap';
     title.append(badge);badges.set(item,badge);
    }
    row.append(title,el(doc,'p',String(item.votes)+' wallet '+(Number(item.votes)===1?'vote':'votes')+' · '+(item.artwork_id?'Artwork exists':item.approved===false?'Awaiting review · Artwork not confirmed':'Artwork not confirmed')));
    const vote=el(doc,'button','Vote'),remove=el(doc,'button','Withdraw vote');for(const b of [vote,remove]){b.type='button';b.className='outline';}
    // Request is an idempotent upsert with one vote per wallet, including pending wishes.
    vote.onclick=()=>write(item.approved===false?'request':'vote',item.name,item.country);remove.onclick=()=>write('withdraw',item.name,item.country);
    const ref=mapReference(item.map);
    if(ref){
     const link=el(doc,'a','Google Maps ↗');link.href=ref;link.target='_blank';link.rel='noopener noreferrer';row.append(link);
    }
    row.append(vote,remove);list.append(row);
   }
   status.textContent='';onItems(data.items);
  }catch(e){onItems(null);available=false;list.replaceChildren();status.textContent=e.message||'Wishlist unavailable.';}
  finally{refresh.disabled=false;setEnabled();}
 }
 async function write(action,island,territory,statusNode=status,link=''){
  const statusTarget=statusNode;
  if(!available||busy){statusTarget.textContent=busy?'Please finish the current request.':'Wishlist unavailable.';return;}
  if(link&&!mapReference(link)){statusTarget.textContent='Enter a Google Maps place or share link.';return;}
  try{normalizeWishText(island);normalizeWishText(territory);}catch{statusTarget.textContent='Check the island name and country or territory before signing in.';return;}
  const {address,provider}=getWallet();if(!address||!provider){statusTarget.textContent='Connect your wallet first, then submit again.';connect();return;}
  busy=true;setEnabled();statusTarget.textContent='Checking wishlist sign-in…';
  try{
   const revision=walletRevision;
   const sameWallet=()=>revision===walletRevision&&getWallet().address?.toLowerCase()===address.toLowerCase()&&getWallet().provider===provider;
   // A previous network failure must not permanently block later sign-in.
   await logoutPending.catch(()=>{});
   if(logoutRequired)await logout();
   if(!sameWallet())throw Error('Wallet changed; submit again.');
   const post=async data=>{
    const r=await fetch('/api/wishlist',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),credentials:'same-origin'});
    const result=await r.json();if(!r.ok)throw Error(result.error||'Wishlist unavailable.');return result;
   };
   const session=await post({auth:'status'});
   if(session.wallet!==address.toLowerCase()){
    if(session.wallet)await post({auth:'logout'});
    await ensureBase(request=>provider.request(request),message=>{statusTarget.textContent=message;});
    if(!sameWallet())throw Error('Wallet changed; submit again.');
    const {message}=await post({auth:'challenge',wallet:address});
    if(!sameWallet()){await logout();throw Error('Wallet changed; submit again.');}
    validateWishlistLogin(message,{domain:doc.location.hostname,wallet:address});
    statusTarget.textContent='Sign in to the wishlist for 30 minutes. No transaction. Reject any wallet safety alert.';
    const signature=await provider.request({method:'personal_sign',params:[messageHex(message),address]});
    if(!sameWallet())throw Error('Wallet changed; submit again.');
    const verified=await post({auth:'verify',signature});
    if(!sameWallet()){await logout();throw Error('Wallet changed; submit again.');}
    if(verified.wallet!==address.toLowerCase())throw Error('Sign-in wallet mismatch.');
   }
   if(!sameWallet())throw Error('Wallet changed; submit again.');
   const payload=normalizeWish({action,wallet:address,nonce:hex(crypto.getRandomValues(new Uint8Array(16))),issuedAt:Date.now(),name:island,country:territory});
   const r=await fetch('/api/wishlist',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(link?{...payload,map:link}:payload),credentials:'same-origin'});
   const data=await r.json();if(!r.ok)throw Error(data.error||'Request not accepted.');
   await load();
   if(!sameWallet())return;
   if(!available){statusTarget.textContent='Saved. Refresh the wishlist to see the latest votes.';return;}
   statusTarget.textContent=data.result==='pending_review'?'Vote recorded. This request is public and open for voting.':data.result==='withdrawn'?'Vote withdrawn.':'Vote recorded.';
  }catch(e){statusTarget.textContent=e?.message||'Request not completed.';}
  finally{busy=false;setEnabled();}
 }
 form.onsubmit=e=>{e.preventDefault();void write('request',name.value,country.value,status,map.hidden?'':map.value.trim());};
 withdraw.onclick=()=>{if(form.reportValidity())void write('withdraw',name.value,country.value);};
 signout.onclick=async()=>{if(busy)return;busy=true;setEnabled();try{await logout();status.textContent='Signed out of wishlist.';}catch{status.textContent='Could not sign out. Session expires automatically.';}finally{busy=false;setEnabled();}};
 refresh.onclick=load;mountWishlistModeration(panel,{getWallet,onUpdated:load});setEnabled();void load();return {write,markMissing,locate(item){badges.get(item)?.closest('.panel')?.scrollIntoView({block:'center'});}};
}
