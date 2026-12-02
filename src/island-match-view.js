import {rankIslandMatches,paletteFromPixels} from './island-match.js';
async function paletteFromImage(src){
 const image=new Image();image.crossOrigin='anonymous';image.referrerPolicy='no-referrer';
 try{
  await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Image timed out')),5000);image.onload=()=>{clearTimeout(timeout);resolve()};image.onerror=()=>{clearTimeout(timeout);reject(Error('Image unavailable'))};image.src=src;});
  const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,32,32);
  return paletteFromPixels(ctx.getImageData(0,0,32,32).data);
 }catch{return [];}
}
export function mountIslandMatch(panel,{sdk,getEditions,preview,onMint}){
 panel.innerHTML='<p class="eyebrow">PERSONAL DISCOVERY</p><h2>FIND YOUR ISLAND</h2><p>Which island matches your Farcaster universe? A free, playful match based on your interests and profile colors.</p><label><input type="checkbox" data-consent> I agree to use the information I enter and optionally my public Farcaster bio, casts and profile picture for this match.</label><p><button class="outline" type="button" data-import>Use my Farcaster profile &amp; casts</button></p><p><label>Profile description<textarea data-bio maxlength="1000" rows="2" placeholder="Your bio or interests"></textarea></label></p><p><label>Recent casts / community topics<textarea data-activity maxlength="4000" rows="3" placeholder="Paste a few public casts or topics"></textarea></label></p><button class="outline" type="button" data-pfp>Use my Farcaster PFP colors</button><p><label>Or choose a profile image locally<input type="file" accept="image/png,image/jpeg,image/webp" data-file></label></p><p><small>Automatic import requires Farcaster sign-in and an enabled service; manual input is always available. Image colors are calculated on this device when the image host permits it. No profile data is stored by this feature.</small></p><button class="primary" type="button" data-match>FIND MY ISLAND</button><p data-status role="status"></p><div data-result></div>';
 const el=s=>panel.querySelector(s),status=el('[data-status]'),result=el('[data-result]');
 let palette=[],seed='',matches=[],index=0,revision=0;
 const consent=()=>el('[data-consent]').checked;
 const reset=()=>{revision++;palette=[];seed='';matches=[];index=0;result.replaceChildren();el('[data-file]').value='';el('[data-bio]').value='';el('[data-activity]').value='';status.textContent='';};
 el('[data-consent]').onchange=()=>{if(!consent())reset();};
 const requireConsent=()=>{if(!consent()){status.textContent='Please agree before using profile data.';return false;}return true;};
 el('[data-import]').onclick=async()=>{
  if(!requireConsent())return;const run=++revision;status.textContent='Importing your public profile…';
  try{
   const r=await sdk.quickAuth.fetch('/api/island-match-profile',{method:'POST',signal:AbortSignal.timeout(12000)});
   if(!r.ok)throw Error('Import unavailable');
   const p=await r.json();if(typeof p.bio!=='string'||typeof p.activity!=='string')throw Error('Invalid profile');
   if(run!==revision||!consent())return;
   el('[data-bio]').value=p.bio.slice(0,1000);el('[data-activity]').value=p.activity.slice(0,4000);
   status.textContent='Public profile imported. Add your PFP colors or find your island.';
  }catch{if(run===revision&&consent())status.textContent='Automatic import unavailable. You can enter your bio and casts manually.';}
 };
 el('[data-pfp]').onclick=async()=>{
  if(!requireConsent())return;const run=++revision;status.textContent='Reading your profile colors…';
  let p=[],fid='';
  try{const c=await sdk.context;fid=String(c?.user?.fid||'');const url=new URL(c?.user?.pfpUrl||'');if(url.protocol==='https:')p=await paletteFromImage(url.href);}catch{}
  if(run!==revision||!consent())return;palette=p;seed=fid;
  status.textContent=p.length?'Profile colors: '+p.join(', '):'Profile image unavailable. Choose a local image or use your interests.';
 };
 el('[data-file]').onchange=async()=>{
  if(!requireConsent()){el('[data-file]').value='';return;}
  const file=el('[data-file]').files?.[0];if(!file)return;
  if(file.size>5*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type)){status.textContent='Choose PNG, JPEG or WebP under 5 MB.';return;}
  const run=++revision,url=URL.createObjectURL(file);let p=[];
  try{p=await paletteFromImage(url);}finally{URL.revokeObjectURL(url);}
  if(run!==revision||!consent())return;palette=p;status.textContent=p.length?'Profile colors: '+p.join(', '):'Image could not be read.';
 };
 function showMatch(){
  result.replaceChildren();const match=matches[index];if(!match)return;
  const title=document.createElement('h2');title.textContent=match.name;
  const info=document.createElement('p');info.textContent=match.orientation+' · '+match.mood+' · #'+match.id;
  const reason=document.createElement('p');reason.textContent=match.reasons.join(' ');
  const action=document.createElement('button');action.className='primary';action.textContent=preview?'Mint not open yet':'WANT TO MINT? · 750,000 $KEY';action.disabled=preview;
  action.onclick=()=>{if(!preview&&consent()&&rankIslandMatches({bio:el('[data-bio]').value,activity:el('[data-activity]').value,palette,seed},getEditions()).some(e=>e.id===match.id))onMint(match.id);};
  const next=document.createElement('button');next.className='outline';next.textContent='Find another match';next.disabled=matches.length<2;next.onclick=()=>{index=(index+1)%matches.length;showMatch();};
  const share=document.createElement('button');share.className='outline';share.textContent='Share my island';
  share.onclick=async()=>{const text='I found my island! 🏝️ '+match.name+' · '+match.orientation+'\nWhich island are you?';try{await sdk.actions.composeCast({text,embeds:[location.origin+'/?mint=blind']});}catch{status.textContent='Open ISLANDS in Farcaster to share your match.';}};
  result.append(title,info,reason,action,next,share);
 }
 el('[data-match]').onclick=()=>{
  if(!requireConsent())return;
  matches=rankIslandMatches({bio:el('[data-bio]').value,activity:el('[data-activity]').value,palette,seed},getEditions(),{preview});index=0;
  status.textContent=matches.length?(preview?'Preview match · NFT availability is not live.':'Your island match'):'No suitable match yet. Try adding interests or profile colors.';
  showMatch();
 };
}
