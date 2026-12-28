import sharp from 'sharp';
import {vectorText} from './card-vector-text.js';
import {atlasThemes,validAtlasTheme} from '../src/atlas-theme.js';
import {readFileSync} from 'node:fs';
import {islandStory,storyThemes} from '../src/island-match-story.js';
import {parsePalette,colorStops} from '../src/island-match-presentation.js';
import {outlinePoints} from '../src/island-match-outline.js';
import aliases from './island-match-card-aliases.js';
import {cardModel,matchCardUrl} from '../src/island-match-card.js';
import catalog from './island-match-card-catalog.js';
const origin='https://islands-kappa.vercel.app';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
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
export function publicMatchCard(id,theme,colors,appearance){
 const atlasTheme=validAtlasTheme(appearance);
 const palette=parsePalette(colors);if(!palette)return null;
 const curated=cardModel(id,theme,catalog);if(curated)return {...curated,palette,atlasTheme,outline:outlineFor(id)};
 if(typeof id!=='string'||!/^geonames:[1-9]\d{0,11}$/.test(id)||typeof theme!=='string'||!/^(0|[1-9]\d?)$/.test(theme)||!storyThemes[Number(theme)])return null;
 const row=worldCatalog().get(id);if(!row)return null;
 const orientation='North-Up',name=row.name;return {id,name,orientation,palette,atlasTheme,story:islandStory({id,name,orientation,contributions:[{key:storyThemes[Number(theme)],weight:1}]}),outline:worldOutlineFor(id)};
}
export function cardUrls(model){
 const page=matchCardUrl(model,origin);const image=new URL(page);image.searchParams.set('format','png');
 return {page,image:image.href,launch:origin+'/?find=1'};
}
export function cardSvg(model){
 const ink='#082818',bg=atlasThemes.find(t=>t.id===validAtlasTheme(model.atlasTheme)).color;
 const colors=colorStops(model.palette),stops=colors.map((c,i)=>'<stop offset="'+i/(colors.length-1)+'" stop-color="'+c+'"/>').join('');
 const points=outlinePoints(model.outline?.points,model.orientation,600,300,292);
 const symbol=points?'<polygon points="'+points+'" fill="url(#island)" stroke="'+ink+'" stroke-width="3" stroke-linejoin="round"/>':'<g transform="translate(600 300)" fill="none" stroke="'+ink+'" stroke-width="3"><circle r="80"/><circle r="60"/><path d="M0 -100V100 M-100 0H100 M0 -54L12 -12 54 0 12 12 0 54 -12 12 -54 0 -12 -12Z" fill="#ffffff" fill-opacity=".4"/></g>';
 const text=(s,y,h,w=1000,color=ink)=>vectorText(s,600,y,h,w,color);
 const label=points?'PROFILE-INSPIRED ISLAND SYMBOL':'ISLAND MATCH';
 const dots=atlasThemes.map((t,i)=>'<circle cx="'+(1000+i*30)+'" cy="65" r="10" fill="'+t.color+'" stroke="'+ink+'" stroke-width="'+(t.color===bg?4:1.5)+'"/>').join('');
 return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800"><defs><linearGradient id="island" x1="0%" y1="0%" x2="100%" y2="100%">'+stops+'</linearGradient><pattern id="grid" width="95" height="95" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><path d="M0 0H95V95" fill="none" stroke="#fff" stroke-opacity=".14" stroke-width="2"/></pattern></defs><rect width="1200" height="800" fill="'+bg+'"/><rect width="1200" height="800" fill="url(#grid)"/><rect x="28" y="28" width="1144" height="744" fill="none" stroke="'+ink+'" stroke-width="2"/><path d="M28 103H1172 M28 718H1172" stroke="'+ink+'" stroke-width="2"/><path d="M67 45L87 65 67 85 47 65Z" fill="none" stroke="'+ink+'" stroke-width="2"/>'+vectorText('I',67,65,17,20,ink)+vectorText('ISLANDS',218,65,30,220,ink)+dots+text('MY ISLAND MATCH',133,21)+ '<rect x="430" y="155" width="340" height="292" fill="#fff" fill-opacity=".22" stroke="'+ink+'" stroke-width="1"/>'+symbol+text(label,472,12)+text(model.name,520,50,1060)+text(model.orientation+' / '+model.id,570,19)+text(model.story.title,611,20,1000)+'<rect x="295" y="645" width="610" height="54" fill="'+ink+'"/>'+text('FIND YOUR ISLAND!',672,24,570,'#ffffff')+text('FREE ARTISTIC MATCH / NOT PROOF OF OWNERSHIP',745,14,1060)+'</svg>';
}
export async function cardPng(model){return sharp(Buffer.from(cardSvg(model))).png().toBuffer();}
export function cardHtml(model){
 const {page,image,launch}=cardUrls(model),title=model.name+' · '+model.story.title+' | ISLANDS';
 const description='I found my island! Which island matches your Farcaster universe? Free artistic discovery.';
 const embed={version:'1',imageUrl:image,button:{title:'Find your island',action:{type:'launch_miniapp',name:'ISLANDS',url:launch}}};
 const frame={...embed,button:{...embed.button,action:{...embed.button.action,type:'launch_frame'}}};
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+'</title><link rel="canonical" href="'+esc(page)+'"><meta property="og:title" content="'+esc(title)+'"><meta property="og:description" content="'+esc(description)+'"><meta property="og:image" content="'+esc(image)+'"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="800"><meta name="fc:miniapp" content="'+esc(JSON.stringify(embed))+'"><meta name="fc:frame" content="'+esc(JSON.stringify(frame))+'"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="'+esc(title)+'"><meta name="twitter:description" content="'+esc(description)+'"><meta name="twitter:image" content="'+esc(image)+'"><meta name="twitter:image:alt" content="'+esc(title)+'"></head><body style="margin:0;background:#122a2a;color:#eee9d8;font:18px system-ui;text-align:center;padding:24px"><main><h1>'+esc(title)+'</h1><img style="width:100%;max-width:900px" width="1200" height="800" src="'+esc(image)+'" alt="'+esc(title)+'"><p>Free artistic recommendation · not proof of ownership.</p><a style="color:#c5d5c5" href="'+esc(launch)+'">FIND YOUR ISLAND →</a></main></body></html>';
}
