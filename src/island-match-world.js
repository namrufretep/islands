import {prepareWorldSignals,artisticWorldScore} from './island-match-artistic.js';
import {geographicSignals} from './island-match-geography.js';
import {rankIslandMatches} from './island-match.js';
import {matchedThemes,paletteLabels} from './island-match-presentation.js';
import {islandStory} from './island-match-story.js';
const hash=s=>{let h=2166136261;for(const c of s){h=Math.imul(h^c.codePointAt(0),16777619);}return h>>>0;};
export function islandMatchState(editions,{released=false}={}){
 if(!editions.length)return 'missing';
 if(editions.some(e=>e.chain?.verified===true&&e.chain?.minted===false&&e.chain?.available===true&&e.chain?.reserved!==true))return 'available';
 if(editions.every(e=>e.chain?.verified===true&&e.chain?.minted===true))return 'collected';
 return released?'unknown':'prepared';
}
// Rank one record per physical island. Artwork state never affects rank; PFP uses only symbolic geography palettes.
export function rankWorldIslands(signals,candidates,{released=false,limit=40}={}){
 const bio=String(signals.bio||'').trim(),activity=String(signals.activity||'').trim(),palette=Array.isArray(signals.palette)?signals.palette:[];
 if(!bio&&!activity&&!palette.length)return [];
 const geo=geographicSignals(bio,activity),seed=String(hash(String(signals.seed||'')+'|'+bio+'|'+activity+'|'+palette.join(',')));
 const artisticSignals=prepareWorldSignals(bio,activity,palette),geoTotal=geo.reduce((n,r)=>n+Math.min(8,r.weight*2),0);
 const seen=new Set(),ranked=[];
 const compare=(a,b)=>b.score-a.score||a.tie-b.tie||a.candidate.key.localeCompare(b.candidate.key);
 const cap=Math.max(1,Math.min(100,Math.trunc(limit)||40));
 for(const c of candidates){
  if(!c?.key||seen.has(c.key))continue;seen.add(c.key);
  const hits=c.geography?geo.filter(r=>r.test(c.geography)):[];
  const geographicScore=geoTotal?10*hits.reduce((sum,r)=>sum+Math.min(8,r.weight*2),0)/geoTotal:0;
  const artistic=artisticWorldScore(c.geography,artisticSignals);
  const score=geographicScore+artistic.score;
  const entry={candidate:c,score,hits,artistic,tie:hash(seed+'|'+c.key)};
  if(ranked.length===cap&&compare(entry,ranked[cap-1])>=0)continue;
  let lo=0,hi=ranked.length;while(lo<hi){const mid=(lo+hi)>>1;if(compare(entry,ranked[mid])<0)hi=mid;else lo=mid+1;}
  ranked.splice(lo,0,entry);if(ranked.length>cap)ranked.pop();
 }
 return ranked.map(({candidate:c,score,hits,artistic:worldArt})=>{
  const reasons=[...worldArt.reasons,...hits.map(r=>r.reason(c.geography))];
  const editions=c.editions||[],state=islandMatchState(editions,{released});
  // Actual artwork colors select orientation only after the physical island is chosen.
  const artistic=rankIslandMatches(signals,editions.map(e=>({...e,chain:null})),{preview:true})[0];
  const available=editions.filter(e=>islandMatchState([e],{released})==='available');
  const chosen=available.find(e=>e.id===artistic?.id)||available[0]||editions.find(e=>e.id===artistic?.id)||editions[0];
  const id=chosen?.id||c.key,orientation=chosen?.orientation||'North-Up';
  const weights=new Map();for(const t of [...worldArt.contributions,...hits.map(r=>({key:r.id,weight:geoTotal?10*Math.min(8,r.weight*2)/geoTotal:0}))])weights.set(t.key,(weights.get(t.key)||0)+t.weight);
  const contributions=[...weights].map(([key,weight])=>({key,weight}));
  const story=islandStory({id,name:c.name,orientation,contributions:contributions.length?contributions:[{key:'discovery',weight:1}]});
  return {id,key:c.key,name:c.name,country:c.country,orientation,mood:chosen?.mood,score,story,state,record:c.record,themes:matchedThemes(contributions),palette:paletteLabels(palette),
   reasons:reasons.length?reasons:['An exploratory suggestion from the world index; no verified geographic interest match was found.'],editionIds:available.map(e=>e.id)};
 });
}
