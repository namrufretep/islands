import sharp from 'sharp';
import {readFileSync} from 'node:fs';
import {islandStory,storyThemes} from '../src/island-match-story.js';
import {parsePalette,colorStops} from '../src/island-match-presentation.js';
import {outlinePoints} from '../src/island-match-outline.js';
import aliases from './island-match-card-aliases.js';
import {cardModel,matchCardUrl} from '../src/island-match-card.js';
import catalog from './island-match-card-catalog.js';
const origin='https://islands-kappa.vercel.app';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const size=(s,max,initial)=>Math.min(initial,Math.floor(max/Math.max(1,Array.from(s).length)*1.6));
let world=null,outlines=null;
const worldOutlines=new Map();
function worldCatalog(){if(world)return world;const review=JSON.parse(readFileSync(new URL('../public/data/island-index-review.json',import.meta.url),'utf8'));const excluded=new Set([...aliases,...review.curatedAliases,...Object.keys(review.duplicateOf)]);const rows=JSON.parse(readFileSync(new URL('../public/data/world-islands.json',import.meta.url),'utf8'));world=new Map(rows.filter(r=>!excluded.has(r.sourceId)).map(r=>[r.sourceId,r]));return world;}
function outlineFor(id){try{outlines??=JSON.parse(readFileSync(new URL('../public/data/island-match-outlines.json',import.meta.url),'utf8'));return outlines[id.slice(0,6)]||null;}catch{return null;}}
function worldOutlineFor(id){
 try{
  const key=id.slice(9),shard=Number(key)%32;
  if(!worldOutlines.has(shard))worldOutlines.set(shard,JSON.parse(readFileSync(new URL('../public/data/world-match-outlines-'+shard+'.json',import.meta.url),'utf8')));
  return worldOutlines.get(shard)?.[key]||null;
 }catch{return null;}
}
export function publicMatchCard(id,theme,colors){
 const palette=parsePalette(colors);if(!palette)return null;
 const curated=cardModel(id,theme,catalog);if(curated)return {...curated,palette,outline:outlineFor(id)};
 if(typeof id!=='string'||!/^geonames:[1-9]\d{0,11}$/.test(id)||typeof theme!=='string'||!/^(0|[1-9]\d?)$/.test(theme)||!storyThemes[Number(theme)])return null;
 const row=worldCatalog().get(id);if(!row)return null;
 const orientation='North-Up',name=row.name;return {id,name,orientation,palette,story:islandStory({id,name,orientation,contributions:[{key:storyThemes[Number(theme)],weight:1}]}),outline:worldOutlineFor(id)};
}
export function cardUrls(model){
 const page=matchCardUrl(model,origin);const image=new URL(page);image.searchParams.set('format','png');
 return {page,image:image.href,launch:origin+'/?find=1'};
}
export function cardSvg(model){
 const n=esc(model.name),t=esc(model.story.title),o=esc(model.orientation);
 const points=outlinePoints(model.outline?.points,model.orientation);
 const colors=colorStops(model.palette);const stops=colors.map((c,i)=>'<stop offset="'+i/(colors.length-1)+'" stop-color="'+c+'"/>').join('');
 const symbol=points?'<polygon points="'+points+'" fill="url(#island)" stroke="#90a99e" stroke-width="2"/><text x="600" y="299" text-anchor="middle" fill="#b9d1c0" font-size="14">'+esc(model.outline.source+(model.palette?.length?' · Profile-inspired colors':''))+'</text>':'<g transform="translate(600 198)" fill="none" stroke="#aac4b2"><circle r="78" opacity=".35"/><circle r="60" opacity=".7"/><path d="M0 -98V-73 M0 73V98 M-98 0H-73 M73 0H98" stroke-width="2"/><path d="M0 -56L13 -12L56 0L13 12L0 56L-13 12L-56 0L-13 -12Z" fill="#c5d5c5" stroke="none"/><circle r="9" fill="#d5bc83" stroke="none"/></g>';
 return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800"><defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="#122a2a"/><stop offset="1" stop-color="#223947"/></linearGradient><linearGradient id="island" x1="0%" y1="0%" x2="100%" y2="100%">'+stops+'</linearGradient></defs><rect width="1200" height="800" fill="url(#bg)"/><rect x="28" y="28" width="1144" height="744" rx="0" fill="none" stroke="#90a99e" stroke-opacity=".55"/>'+symbol+'<g text-anchor="middle" font-family="DejaVu Sans,sans-serif"><text x="600" y="81" fill="#c6d9cd" font-size="26" letter-spacing="7">ISLANDS · PERSONAL DISCOVERY</text><text x="600" y="329" fill="#b9d1c0" font-size="24" letter-spacing="5">MY ISLAND MATCH</text><text x="600" y="414" fill="#f3f0e2" font-weight="bold" font-size="'+size(model.name,1000,68)+'">'+n+'</text><text x="600" y="462" fill="#b9d1c0" font-size="23">'+o+' · #'+esc(model.id)+'</text><path d="M260 500H940" stroke="#90a99e" stroke-opacity=".6"/><text x="600" y="570" font-family="DejaVu Serif,serif" font-style="italic" fill="#e1c98f" font-size="'+size(model.story.title,950,44)+'">'+t+'</text><rect x="310" y="635" width="580" height="68" rx="34" fill="#c5d5c5"/><text x="600" y="679" fill="#16332f" font-size="28" font-weight="bold">FIND YOUR ISLAND</text><text x="600" y="741" fill="#b9d1c0" font-size="18">FREE ARTISTIC MATCH · NOT PROOF OF OWNERSHIP</text></g></svg>';
}
export async function cardPng(model){return sharp(Buffer.from(cardSvg(model))).png().toBuffer();}
export function cardHtml(model){
 const {page,image,launch}=cardUrls(model),title=model.name+' · '+model.story.title+' | ISLANDS';
 const description='I found my island! Which island matches your Farcaster universe? Free artistic discovery.';
 const embed={version:'1',imageUrl:image,button:{title:'Find your island',action:{type:'launch_miniapp',name:'ISLANDS',url:launch}}};
 const frame={...embed,button:{...embed.button,action:{...embed.button.action,type:'launch_frame'}}};
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+'</title><link rel="canonical" href="'+esc(page)+'"><meta property="og:title" content="'+esc(title)+'"><meta property="og:description" content="'+esc(description)+'"><meta property="og:image" content="'+esc(image)+'"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="800"><meta name="fc:miniapp" content="'+esc(JSON.stringify(embed))+'"><meta name="fc:frame" content="'+esc(JSON.stringify(frame))+'"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="'+esc(image)+'"></head><body style="margin:0;background:#122a2a;color:#eee9d8;font:18px system-ui;text-align:center;padding:24px"><main><h1>'+esc(title)+'</h1><img style="width:100%;max-width:900px" width="1200" height="800" src="'+esc(image)+'" alt="'+esc(title)+'"><p>Free artistic recommendation · not proof of ownership.</p><a style="color:#c5d5c5" href="'+esc(launch)+'">FIND YOUR ISLAND →</a></main></body></html>';
}
