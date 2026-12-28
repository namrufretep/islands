import {paletteFromPixels} from './island-match.js';
import {rankWorldIslands} from './island-match-world.js';
import {collectIslandSignals} from './island-match-flow.js';
import {outlinePoints} from './island-match-outline.js';
import {colorStops} from './island-match-presentation.js';
import {matchCardUrl,matchXShareUrl} from './island-match-card.js';
import {matchShareText} from './island-match-story.js';
import './island-match.css';
async function paletteFromImage(src){
 const image=new Image();image.crossOrigin='anonymous';image.referrerPolicy='no-referrer';
 try{
  await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Image timed out')),5000);image.onload=()=>{clearTimeout(timeout);resolve()};image.onerror=()=>{clearTimeout(timeout);reject(Error('Image unavailable'))};image.src=src;});
  const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,32,32);
  return paletteFromPixels(ctx.getImageData(0,0,32,32).data);
 }catch{return [];}
}
function timed(p,ms){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Timed out')),ms);})]).finally(()=>clearTimeout(timer));}
let outlineCatalog=null;
const worldOutlineCatalogs=new Map();
async function matchOutline(match){
 if(/^\d{6}-[NS]$/.test(match.id)){
  outlineCatalog??=fetch('/data/island-match-outlines.json').then(r=>{if(!r.ok)throw Error();return r.json();}).catch(()=>{outlineCatalog=null;return null;});
  return (await outlineCatalog)?.[match.id.slice(0,6)]||null;
 }
 if(!/^geonames:[1-9]\d{0,11}$/.test(match.id))return null;
 const id=match.id.slice(9),shard=Number(id)%32;
 if(!worldOutlineCatalogs.has(shard)){
  worldOutlineCatalogs.set(shard,fetch('/data/world-match-outlines-'+shard+'.json').then(r=>{if(!r.ok)throw Error();return r.json();}).catch(()=>{worldOutlineCatalogs.delete(shard);return null;}));
 }
 return (await worldOutlineCatalogs.get(shard))?.[id]||null;
}
export function mountIslandMatch(panel,{sdk,getCandidates,released,preview,testMode=false,onMint,onView,onRequest}){
 panel.classList.add('island-match-panel');
 panel.innerHTML='<div class="im-hero"><svg viewBox="0 0 120 90" aria-hidden="true"><ellipse cx="60" cy="45" rx="47" ry="35" fill="none" stroke="currentColor" opacity=".3"/><ellipse cx="60" cy="45" rx="35" ry="26" fill="none" stroke="currentColor" opacity=".5"/><path d="M47 13 61 19 65 29 82 35 77 48 88 59 69 70 61 62 45 76 34 61 40 48 28 38 41 29Z" fill="#b9d1c0" stroke="#607e70" stroke-width="2"/><path d="M60 4v9M60 77v9M5 45h11M104 45h11" stroke="currentColor"/></svg><p class="eyebrow">PERSONAL DISCOVERY · FREE</p><h2>FIND YOUR ISLAND</h2><p>Every island has its own character. Which one matches your Farcaster universe?</p></div><div class="im-controls"><label class="im-consent"><input type="checkbox" data-consent> <span>Use my public bio, recent casts and PFP colors for this one-time artistic match. My FID is sent to our profile service and Hypersnap; colors are sampled on my device.</span></label><button class="primary im-main" type="button" data-match>FIND MY ISLAND</button><details class="im-manual"><summary>Prefer to enter your own interests?</summary><label>Profile description<textarea data-bio maxlength="1000" rows="2" placeholder="Art, sailing, music, building…"></textarea></label><label>Recent casts / community topics<textarea data-activity maxlength="4000" rows="3" placeholder="Paste public casts or topics"></textarea></label><label>Optional profile image<input type="file" accept="image/png,image/jpeg,image/webp" data-file></label><button class="outline" type="button" data-manual>Match my own inputs</button></details><p data-status role="status" aria-live="polite"></p><div data-result></div><small>Artistic recommendation, not a personality test. No profile text is stored by this feature.</small></div>';
 const el=s=>panel.querySelector(s),status=el('[data-status]'),result=el('[data-result]'),main=el('[data-match]'),manualButton=el('[data-manual]');
 let palette=[],signals=null,matches=[],index=0,revision=0,miniApp=false;
 void Promise.resolve().then(()=>sdk.isInMiniApp()).then(value=>{miniApp=value===true;}).catch(()=>{});
 const consent=()=>el('[data-consent]').checked;
 const busy=v=>{main.disabled=v;manualButton.disabled=v;main.textContent=v?'FINDING YOUR ISLAND…':'FIND MY ISLAND';panel.setAttribute('aria-busy',String(v));};
 const reset=()=>{revision++;palette=[];signals=null;matches=[];index=0;result.replaceChildren();el('[data-file]').value='';el('[data-bio]').value='';el('[data-activity]').value='';status.textContent='';busy(false);};
 el('[data-consent]').onchange=()=>{if(!consent())reset();};
 const requireConsent=()=>{if(!consent()){status.textContent='Please agree before using profile data.';return false;}return true;};
 const manual=()=>({bio:el('[data-bio]').value,activity:el('[data-activity]').value,palette});
 el('[data-file]').onchange=async()=>{
  if(!requireConsent()){el('[data-file]').value='';return;}
  const file=el('[data-file]').files?.[0];if(!file)return;
  if(file.size>5*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type)){status.textContent='Choose PNG, JPEG or WebP under 5 MB.';return;}
  const run=++revision,url=URL.createObjectURL(file);let p=[];busy(true);
  try{p=await paletteFromImage(url);}finally{URL.revokeObjectURL(url);}
  if(run!==revision||!consent())return;palette=p;busy(false);status.textContent=p.length?'Profile colors ready.':'Image could not be read.';
 };
 function showMatch(){
  result.replaceChildren();const match=matches[index];if(!match)return;
  const card=document.createElement('div');card.className='im-result';
  const label=document.createElement('p');label.className='eyebrow';label.textContent=testMode?'YOUR ISLAND MATCH · TEST':'YOUR ISLAND MATCH';
  const title=document.createElement('h2');title.textContent=match.name;
  const symbol=document.createElement('div');symbol.className='im-island-symbol';symbol.setAttribute('aria-hidden','true');
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 220 140');
  const circle=document.createElementNS(ns,'circle');circle.setAttribute('cx','110');circle.setAttribute('cy','70');circle.setAttribute('r','48');circle.setAttribute('fill','none');circle.setAttribute('stroke','currentColor');circle.setAttribute('opacity','.35');
  const compass=document.createElementNS(ns,'path');compass.setAttribute('d','M110 32L120 60L148 70L120 80L110 108L100 80L72 70L100 60Z');compass.setAttribute('fill','currentColor');svg.append(circle,compass);symbol.append(svg);
  const caption=document.createElement('small');caption.className='im-outline-caption';caption.textContent='Compass symbol · outline unavailable';
  void matchOutline(match).then(data=>{const points=outlinePoints(data?.points,match.orientation,110,70,126);if(!points||!symbol.isConnected)return;
   const defs=document.createElementNS(ns,'defs'),gradient=document.createElementNS(ns,'linearGradient');gradient.id='im-match-gradient';gradient.setAttribute('x1','0%');gradient.setAttribute('y1','0%');gradient.setAttribute('x2','100%');gradient.setAttribute('y2','100%');
   const colors=colorStops(match.palette);colors.forEach((color,i)=>{const stop=document.createElementNS(ns,'stop');stop.setAttribute('offset',String(i/(colors.length-1)));stop.setAttribute('stop-color',color);gradient.append(stop);});defs.append(gradient);
   const poly=document.createElementNS(ns,'polygon');poly.setAttribute('points',points);poly.setAttribute('fill','url(#im-match-gradient)');poly.setAttribute('stroke',colors.at(-1));poly.setAttribute('stroke-width','1.4');svg.replaceChildren(defs,poly);
   caption.textContent='Simplified shoreline · '+(match.palette?.length?'profile-inspired colors':'collection colors');
  }).catch(()=>{});
  const info=document.createElement('p');info.className='im-edition';info.textContent=match.country+' · '+(match.state==='missing'?'Artwork not created yet':match.orientation+' · '+match.mood);
  const story=document.createElement('div');story.className='im-story';
  if(match.story){const subtitle=document.createElement('h3');subtitle.textContent=match.story.title;const poem=document.createElement('p');poem.textContent=match.story.poem;story.append(subtitle,poem);}
  const explanation=document.createElement('details');explanation.className='im-explanation';const summary=document.createElement('summary');summary.textContent='Why this island?';explanation.open=true;
  const reasons=document.createElement('ul');for(const text of match.reasons){const li=document.createElement('li');li.textContent=text;reasons.append(li);}explanation.append(summary,reasons);
  if(match.themes?.length){const themes=document.createElement('div');themes.className='im-themes';for(const name of match.themes){const tag=document.createElement('span');tag.textContent=name;themes.append(tag);}story.append(themes);}
  if(match.themes?.length>1){const combination=document.createElement('p');combination.className='im-combination';combination.textContent='Your match brings together '+new Intl.ListFormat('en',{style:'long',type:'conjunction'}).format(match.themes.map(t=>t.toLowerCase()))+'. These are artistic associations, not a personality assessment.';story.append(combination);}
  const action=document.createElement('button');action.className='primary im-main';action.textContent=match.state==='missing'?(testMode?'VIEW UNCREATED ISLAND':'REQUEST MY ISLAND'):match.state==='collected'?'VIEW COLLECTED ISLAND':match.state==='available'?'WANT TO MINT?':'VIEW ISLAND';action.disabled=false;
  const price=document.createElement('small');price.textContent=match.state==='missing'?(testMode?'Wishlist is not part of this test · no purchase':'Request via the wishlist · no purchase'):match.state==='available'&&!preview?'Destination · 750,000 $KEY before verified staking discounts':match.state==='prepared'?'Artwork prepared · mint not open yet':match.state==='unknown'?'Availability not verified':'View island details';
  action.onclick=async()=>{if(!consent())return;if(match.state==='missing')return onRequest(match);if(match.state==='available'&&!preview){try{const latest=rankWorldIslands(signals,await getCandidates(),{released}).find(e=>e.key===match.key);if(consent()&&latest?.editionIds.includes(match.id))return onMint(match.id);}catch{}status.textContent='Availability changed or could not be verified.';return;}onView(match);};
  const next=document.createElement('button');next.className='outline';next.textContent='Find another match';next.disabled=matches.length<2;next.onclick=()=>{index=(index+1)%matches.length;showMatch();};
  const share=document.createElement('button');share.className='outline';share.textContent='Share on Farcaster';
  share.onclick=async()=>{if(!consent())return;const text=matchShareText(match);try{await sdk.actions.composeCast({text,embeds:[matchCardUrl({...match,atlasTheme:document.documentElement.dataset.atlasTheme},location.origin)]});}catch{status.textContent='Open ISLANDS in Farcaster to share your match.';}};
  const shareX=document.createElement('a');shareX.className='outline im-share-link';shareX.textContent='Share on X ↗';shareX.target='_blank';shareX.rel='noopener noreferrer';
  try{shareX.href=matchXShareUrl({...match,atlasTheme:document.documentElement.dataset.atlasTheme},location.origin);}catch{shareX.hidden=true;}
  shareX.onclick=async event=>{
   if(!consent()){event.preventDefault();return;}
   if(!miniApp||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
   event.preventDefault();
   try{await sdk.actions.openUrl(shareX.href);}catch{miniApp=false;status.textContent='Could not open X. Tap Share on X again to open the web composer.';}
  };
  const actions=document.createElement('div');actions.className='im-actions';actions.append(next,share,shareX);
  card.append(label,symbol,caption,title,info,story,explanation,action,price,actions);result.append(card);
 }
 async function finish(data,note='',run=revision){
  busy(true);status.textContent='Searching the world island index…';
  try{const candidates=await getCandidates();if(run!==revision||!consent())return;signals=data;matches=rankWorldIslands(data,candidates,{released});index=0;
  status.textContent=(note?note+' ':'')+(matches.length?'Your island match · '+candidates.length.toLocaleString('en-US')+' index candidates':'No suitable match yet. Try adding your interests or profile colors.');showMatch();}
  catch{if(run===revision&&consent())status.textContent='World index unavailable. Please try again.';}
  finally{if(run===revision)busy(false);}
 }
 manualButton.onclick=()=>{if(!requireConsent())return;revision++;void finish(manual());};
 main.onclick=async()=>{
  if(!requireConsent())return;
  const run=++revision;busy(true);result.replaceChildren();signals=null;matches=[];status.textContent='Reading your public profile and picture colors…';
  let profileNotice='Public profile import unavailable. You can enter interests manually.';
  const data=await collectIslandSignals({
   profile:async()=>{if(!await timed(sdk.isInMiniApp(),3000))throw Error('Not in Farcaster');const r=await timed(sdk.quickAuth.fetch('/api/island-match-profile',{method:'POST',signal:AbortSignal.timeout(12000)}),15000);if(!r.ok){profileNotice=r.status===429?'Profile lookup is busy. Try again in a minute or enter interests manually.':r.status===401?'Farcaster sign-in could not be verified. You can enter interests manually.':r.status===403?'Automatic profile import is not available for this account yet. Enter interests manually.':'Public profile import temporarily unavailable. Enter interests manually.';throw Error('Import unavailable');}return r.json();},
   pfp:async()=>{const c=await timed(sdk.context,4000);const url=new URL(c?.user?.pfpUrl||'');if(url.protocol!=='https:')throw Error('Invalid image');return {fid:String(c?.user?.fid||''),palette:await paletteFromImage(url.href)};}
  },manual());
  if(run!==revision||!consent())return;busy(false);
  const note=[data.profileOK?'Public profile read.':profileNotice,data.pfpOK&&data.palette.length?'PFP colors read.':'PFP colors unavailable.'].join(' ');
  if(!data.profileOK)el('.im-manual').open=true;
  void finish(data,note,run);
 };
}
