import {ensureBase} from './base-network.js';
import {CREATOR_ADDRESS} from './launch-config.js';
import {moderationMessage,normalizeModeration} from './wishlist-moderation.js';
import {toHex} from 'viem';
export function mountWishlistModeration(root,{getWallet,onUpdated}){
 const doc=root.ownerDocument, panel=doc.createElement('details');panel.hidden=true;
 const summary=doc.createElement('summary');summary.textContent='Creator · Review island requests';
 const load=doc.createElement('button');load.type='button';load.className='outline';load.textContent='Review pending requests';
 const status=doc.createElement('p');status.setAttribute('role','status');
 const list=doc.createElement('div');panel.append(summary,load,status,list);root.append(panel);
 let busy=false,version=0;
 const creator=()=>getWallet().address?.toLowerCase()===CREATOR_ADDRESS.toLowerCase()&&!!getWallet().provider;
 const sync=()=>{version++;panel.hidden=!creator();list.replaceChildren();status.textContent='';};
 const disable=()=>{load.disabled=busy;for(const b of list.querySelectorAll('button'))b.disabled=busy;};
 async function run(action,key=''){
  if(busy||!creator())return;
  const w=getWallet(),v=version;busy=true;disable();status.textContent='Confirm the moderation signature. No transaction or gas.';
  try{
   await ensureBase(request=>w.provider.request(request),message=>{status.textContent=message;});
   if(v!==version||!creator()||w.provider!==getWallet().provider)throw Error('Wallet changed.');
   status.textContent='Confirm the moderation signature. No transaction or gas.';
   const nonce=toHex(crypto.getRandomValues(new Uint8Array(16))).slice(2);
   const p=normalizeModeration({action,wallet:w.address,nonce,issuedAt:Date.now(),key});
   const signature=await w.provider.request({method:'personal_sign',params:[toHex(moderationMessage(p,doc.location.hostname)),w.address]});
   if(v!==version||!creator()||w.provider!==getWallet().provider)throw Error('Wallet changed.');
   const r=await fetch('/api/wishlist-admin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...p,signature}),signal:AbortSignal.timeout(15000)});
   const data=await r.json();if(!r.ok||!Array.isArray(data.items))throw Error(data.error||'Moderation unavailable.');
   if(v!==version||!creator())return;
   list.replaceChildren();
   for(const item of data.items){
    const row=doc.createElement('div'),name=doc.createElement('p');name.textContent=item.name+' · '+item.country+' · '+item.votes+' votes';row.append(name);
    for(const [act,label] of [['approve','Approve'],['reject','Reject']]){
     const b=doc.createElement('button');b.type='button';b.className='outline';b.textContent=label;b.onclick=()=>void run(act,item.key);row.append(b);
    }list.append(row);
   }
   status.textContent=data.items.length?'Pending geographic review: '+data.items.length:'No pending requests.';
   if(action!=='list')void onUpdated?.();
  }catch(e){if(v===version)status.textContent=e.message||'Moderation unavailable.';}finally{busy=false;disable();}
 }
 load.onclick=()=>void run('list');doc.addEventListener('islands-wallet-changed',sync);sync();
}
