import {geographicSignals} from './island-match-geography.js';
import {rankIslandMatches} from './island-match.js';
import {islandStory} from './island-match-story.js';
const hash=s=>{let h=2166136261;for(const c of s){h=Math.imul(h^c.codePointAt(0),16777619);}return h>>>0;};
export function islandMatchState(editions,{released=false}={}){
 if(!editions.length)return 'missing';
 if(editions.some(e=>e.chain?.verified===true&&e.chain?.minted===false&&e.chain?.available===true&&e.chain?.reserved!==true))return 'available';
 if(editions.every(e=>e.chain?.verified===true&&e.chain?.minted===true))return 'collected';
 return released?'unknown':'prepared';
}
// Rank one record per physical index entry. NFT state and color data never affect geographic rank.
export function rankWorldIslands(signals,candidates,{released=false,limit=40}={}){
 const bio=String(signals.bio||'').trim(),activity=String(signals.activity||'').trim(),palette=Array.isArray(signals.palette)?signals.palette:[];
 if(!bio&&!activity&&!palette.length)return [];
 const geo=geographicSignals(bio,activity),seed=String(hash(String(signals.seed||'')+'|'+bio+'|'+activity+'|'+palette.join(',')));
 const seen=new Set(),ranked=[];
 const compare=(a,b)=>b.score-a.score||a.tie-b.tie||a.candidate.key.localeCompare(b.candidate.key);
 const cap=Math.max(1,Math.min(100,Math.trunc(limit)||40));
 for(const c of candidates){
  if(!c?.key||seen.has(c.key))continue;seen.add(c.key);
  const hits=c.geography?geo.filter(r=>r.test(c.geography)):[];
  const score=hits.reduce((sum,r)=>sum+Math.min(8,r.weight*2),0);
  const entry={candidate:c,score,hits,tie:hash(seed+'|'+c.key)};
  if(ranked.length===cap&&compare(entry,ranked[cap-1])>=0)continue;
  let lo=0,hi=ranked.length;while(lo<hi){const mid=(lo+hi)>>1;if(compare(entry,ranked[mid])<0)hi=mid;else lo=mid+1;}
  ranked.splice(lo,0,entry);if(ranked.length>cap)ranked.pop();
 }
 return ranked.map(({candidate:c,score,hits})=>{
  const reasons=hits.map(r=>r.reason(c.geography));
  const editions=c.editions||[],state=islandMatchState(editions,{released});
  // Palette and artistic interests select orientation only after the island is chosen.
  const artistic=rankIslandMatches(signals,editions.map(e=>({...e,chain:null})),{preview:true})[0];
  const available=editions.filter(e=>islandMatchState([e],{released})==='available');
  const chosen=available.find(e=>e.id===artistic?.id)||available[0]||editions.find(e=>e.id===artistic?.id)||editions[0];
  const id=chosen?.id||c.key,orientation=chosen?.orientation||'North-Up';
  const contributions=hits.map(r=>({key:r.id,weight:Math.min(8,r.weight*2)}));
  const story=islandStory({id,name:c.name,orientation,contributions:contributions.length?contributions:[{key:'discovery',weight:1}]});
  return {id,key:c.key,name:c.name,country:c.country,orientation,mood:chosen?.mood,score,story,state,record:c.record,
   reasons:reasons.length?reasons:['An exploratory suggestion from the world index; no verified geographic interest match was found.'],editionIds:available.map(e=>e.id)};
 });
}
