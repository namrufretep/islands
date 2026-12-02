// Artistic matching only: no identity, demographics or personality inference.
import {geographicSignals,scoreGeography} from './island-match-geography.js';
import {islandStory} from './island-match-story.js';
const themes=[
 {name:'Ocean & exploration',words:['ocean','sea','sailing','surf','travel','explore','adventure','diving','water','beach'],mood:/ocean|atlantic|pacific|marine|aqua|turquoise|blue|lapis/i,reason:'Ocean-inspired colors echo the exploration themes you shared.'},
 {name:'Art & design',words:['art','artist','design','music','creative','painting','drawing','photography','nft','artwork','poetry','composer'],mood:/rose|orchid|amethyst|purple|violet|coral|gold|copper|lilac|pink/i,reason:'Expressive mineral colors echo your creative interests.'},
 {name:'Nature & landscapes',words:['nature','forest','garden','hiking','mountain','plants','trees','landscape','wildlife','outdoors'],mood:/jade|green|emerald|malachite|olive|forest|moss|sage|peridot/i,reason:'Natural green and mineral tones echo your landscape interests.'},
 {name:'Technology & building',words:['code','coding','builder','build','developer','software','tech','crypto','ethereum','base','farcaster','programming'],mood:/steel|silver|graphite|indigo|slate|obsidian|midnight|night/i,reason:'Deep mineral and metallic tones echo your building interests.'},
 {name:'Sun & warmth',words:['sun','summer','warm','food','coffee','sunset','cooking','yellow','orange','desert'],mood:/amber|gold|saffron|terracotta|copper|sand|ochre|cream|yellow/i,reason:'Warm mineral colors echo the sunny themes you shared.'}
];
const colors={blue:/blue|lapis|indigo|ocean|navy|azure/i,green:/jade|emerald|green|malachite|olive|sage|moss/i,red:/red|garnet|ruby|blood|terracotta|coral/i,purple:/purple|amethyst|violet|orchid|lilac|plum/i,orange:/amber|orange|copper|gold|saffron|ochre/i,neutral:/silver|ash|gray|grey|stone|slate|cream|white|black|graphite|obsidian/i};
function tokens(s){return new Set(String(s||'').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]);}
function hash(s){let h=2166136261;for(const c of s){h=Math.imul(h^c.codePointAt(0),16777619);}return h>>>0;}
export function paletteFromPixels(pixels){
 const count={};for(let i=0;i+3<pixels.length;i+=4){if(pixels[i+3]<128)continue;
  const [r,g,b]=[pixels[i],pixels[i+1],pixels[i+2]].map(n=>n/255),hi=Math.max(r,g,b),lo=Math.min(r,g,b),delta=hi-lo;
  let c='neutral';
  if(delta>.14&&hi>.14){let h=hi===r?60*((g-b)/delta%6):hi===g?60*((b-r)/delta+2):60*((r-g)/delta+4);h=(h+360)%360;c=h<15||h>=345?'red':h<75?'orange':h<165?'green':h<255?'blue':h<315?'purple':'red';}
  count[c]=(count[c]||0)+1;
 }
 return Object.keys(count).sort((a,b)=>count[b]-count[a]).slice(0,2);
}
export function rankIslandMatches({bio='',activity='',palette=[],seed=''},editions,{preview=false}={}){
 const b=tokens(bio),a=tokens(activity);
 const signals=themes.map(t=>({...t,score:t.words.reduce((n,w)=>n+(b.has(w)?2:0)+(a.has(w)?3:0),0)})).filter(t=>t.score>0);
 const validColors=[...new Set(palette)].filter(c=>Object.hasOwn(colors,c));
 const geoSignals=geographicSignals(bio,activity);
 if(!signals.length&&!validColors.length&&!geoSignals.length)return [];
 const seen=new Set();
 return editions.filter(e=>{
  if(!/^\d{6}-[NS]$/.test(e?.id||'')||seen.has(e.id)||e.chain?.minted===true||e.chain?.reserved===true)return false;
  seen.add(e.id);
  return preview?true:e.chain?.verified===true&&e.chain?.minted===false&&e.chain?.available===true;
 }).map(e=>{
  const paletteText=[e.mood,...(e.artworkColors||[])].filter(Boolean).join(' ');
  const matches=signals.filter(t=>t.mood.test(paletteText));
  const cs=validColors.filter(c=>colors[c].test(paletteText));
  const geo=scoreGeography(e.geography,geoSignals);
  const contributions=[...matches.map(t=>({key:t.name,weight:t.score})),...(e.geography?geoSignals.filter(r=>r.test(e.geography)).map(r=>({key:r.id,weight:Math.min(8,r.weight*2)})):[]),...(cs.length?[{key:'palette',weight:cs.length*5}]:[])];
  const story=islandStory({id:e.id,name:e.name,orientation:e.orientation,contributions});
  return {id:e.id,name:e.name,orientation:e.orientation,mood:e.mood,story,score:matches.reduce((n,t)=>n+t.score,0)+cs.length*5+geo.score,
    reasons:[...geo.reasons,...matches.map(t=>t.reason),...(cs.length?['The artwork palette echoes colors in your profile picture.']:[])],tie:hash(seed+'|'+e.id)};
 }).filter(e=>e.score>0).sort((x,y)=>y.score-x.score||x.tie-y.tie||x.id.localeCompare(y.id));
}
