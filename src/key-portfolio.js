import {discount} from './pricing.js';
const integer=value=>/^[0-9]+$/.test(String(value??''))?BigInt(value):null;
export function keyCount(value){const count=integer(value);return count===null?'Unavailable':count.toLocaleString('en-US');}
export function unlockLabel(value){
 if(value==null)return 'No scheduled unlock';
 const date=new Date(value);return Number.isNaN(date.getTime())?'Unavailable':date.toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'});
}
const creatorName=item=>String(item.username??'').replace(/^@/,'').toLowerCase();
export function portfolioSummary(items,{complete=true}={}){
 const unique=[...new Map(items.map(i=>[marketKey(i),i])).values()];
 const sum=field=>{const values=unique.map(i=>integer(i[field]));return values.some(v=>v===null)?null:values.reduce((a,b)=>a+b,0n);};
 const liquid=sum('liquidKeys'),staked=sum('stakedKeys');
 const eligibleItems=[...new Map(items.filter(i=>i.type==='creator').map(i=>[marketKey(i),i])).values()];
 const eligibleValues=eligibleItems.map(i=>integer(i.stakedKeys));
 const creatorStake=eligibleValues.some(v=>v===null)?null:eligibleValues.reduce((a,b)=>a+b,0n);
 // This is an indexed preview, not a verified or signed mint quote.
 const tier=count=>count===null?null:discount(Number(count>50n?50n:count));
 return {complete,liquid,staked,total:liquid===null||staked===null?null:liquid+staked,
  creatorStake:complete?creatorStake:null,creatorDiscount:complete?tier(creatorStake):null,
  eligibleStake:complete?staked:null,eligibleDiscount:complete?tier(staked):null,
  allStakeDiscount:complete?tier(staked):null};
}
function marketKey(item){
 const id=item.tokenId??item.id??item.marketId;
 if(id!=null&&String(id).length)return String(id);
 if(item.type&&item.username)return item.type+':'+creatorName(item);
 throw Error('Market identity unavailable');
}
function element(doc,tag,text,className){const node=doc.createElement(tag);if(text!=null)node.textContent=text;if(className)node.className=className;return node;}
function identity(doc,item){
 const heading=element(doc,'div',null,'key-identity');
 const name=element(doc,'h3',item.name||item.username||'Unnamed creator');
 const info=element(doc,'div');info.append(name);
 info.append(element(doc,'p',(['channel','club'].includes(item.type)?'Club':'Creator')+(item.username?' · @'+item.username:'')));
 if(typeof item.avatarUrl==='string'&&item.avatarUrl.startsWith('https://')){
  const image=element(doc,'img');image.src=item.avatarUrl;image.alt='';image.width=image.height=44;image.loading='lazy';image.referrerPolicy='no-referrer';image.onerror=()=>image.remove();heading.append(image);
 }
 heading.append(info);return heading;
}
export function renderKeyHoldings(data,out,{wallet='',onMore=null,complete=!data?.nextCursor}={}){
 const doc=out.ownerDocument;out.replaceChildren();
 if(wallet)out.append(element(doc,'p','Wallet: '+wallet,'key-wallet'));
 if(!Array.isArray(data?.items))throw Error('Holdings unavailable');
 const items=data.items;
 if(!items.length){out.append(element(doc,'p','No Creator or Club Keys found for this wallet.'));return;}
 const summary=element(doc,'dl',null,'key-counts key-summary');
 const counts=portfolioSummary(items,{complete});
 for(const [label,value] of [['Creators / clubs shown',String(items.length)],['Available keys shown',keyCount(counts.liquid)],['Staked keys shown',keyCount(counts.staked)],['Total keys'+(complete?'':' (partial)'),keyCount(counts.total)]])summary.append(element(doc,'dt',label),element(doc,'dd',value));
 out.append(summary);
 const list=element(doc,'div',null,'key-holdings');
 for(const item of items){
  const card=element(doc,'article',null,'key-holding');card.append(identity(doc,item));
  const counts=element(doc,'dl',null,'key-counts');
  for(const [label,value] of [['Available',keyCount(item.liquidKeys)],['Staked',keyCount(item.stakedKeys)],['Total',keyCount(portfolioSummary([item]).total)],['Unlocked stake',keyCount(item.unlockedKeys)],['Next unlock',unlockLabel(item.nextUnlockAt)]])counts.append(element(doc,'dt',label),element(doc,'dd',value));
  card.append(counts);list.append(card);
 }
 out.append(list);
 const note=element(doc,'small',(complete?'All result pages loaded. ':'Partial results — loading or retry required. ')+'Indexed BaseFriend balances may update with a delay. Unlocked stake is included in staked keys.');out.append(note);
 if(data.nextCursor&&onMore){const more=element(doc,'button','Load more keys','outline');more.type='button';more.onclick=()=>onMore(data.nextCursor);out.append(more);}
}
export function renderCreatorMarkets(data,out){
 out.replaceChildren();if(!Array.isArray(data?.items))throw Error('Creator search unavailable');
 if(!data.items.length){out.append(element(out.ownerDocument,'p','No creators found.'));return;}
 for(const item of data.items){const card=element(out.ownerDocument,'article',null,'key-holding');card.append(identity(out.ownerDocument,item));out.append(card);}
}
export function createKeyPortfolio(out,{fetchPage,onBusy=()=>{},onPortfolio=()=>{}}){
 let generation=0,items=[],wallet='',busy=false,seen=new Set();
 const show=(nextCursor,complete)=>{renderKeyHoldings({items,nextCursor},out,{wallet,complete,onMore:cursor=>loadMore(cursor)});onPortfolio({...portfolioSummary(items,{complete}),wallet});};
 async function request(cursor,version){
  busy=true;onBusy(true);let next=cursor;
  try{
   for(let page=0;page<100;page++){
    const current=next;
    if(current&&seen.has(current))throw Error('Repeated cursor');
    const data=await fetchPage(wallet,current);
    if(version!==generation)return;
    if(!Array.isArray(data?.items))throw Error('Holdings unavailable');
    items=[...new Map([...items,...data.items].map(item=>[marketKey(item),item])).values()];
    if(current)seen.add(current);
    next=data.nextCursor??null;
    if(next!==null&&(typeof next!=='string'||!next.length))throw Error('Invalid cursor');
    show(next,!next);
    if(!next)return;
   }
   throw Error('Too many pages');
  }catch{
   if(version!==generation)return;
   if(!items.length){out.textContent='Could not load your keys. Please try again.';onPortfolio(null);}
   else{show(next,false);out.append(element(out.ownerDocument,'p','Some holdings could not be loaded. Totals are incomplete; retry or refresh.'));}
  }finally{if(version===generation){busy=false;onBusy(false);}}
 }
 async function loadMore(cursor){if(busy)return;await request(cursor,generation);}
 return {
  async load(address){
   const version=++generation;wallet=address;items=[];seen=new Set();onPortfolio(null);
   if(!/^0x[0-9a-fA-F]{40}$/.test(address)){busy=false;onBusy(false);out.textContent='Enter a valid Base wallet address.';return;}
   out.textContent='Loading all your keys…';await request(null,version);
  },
  clear(){generation++;items=[];wallet='';busy=false;seen=new Set();onBusy(false);onPortfolio(null);out.replaceChildren();}
 };
}
