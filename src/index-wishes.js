import {foldIslandSearch} from './index-navigation.js';

export function wishKey(name,country){
 return [name,country].map(s=>String(s||'').normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase()).join('\n');
}
const folded=(name,country)=>foldIslandSearch(wishKey(name,country));
export function matchWishlist(rows,items){
 const byRow=new Map(),matched=new Set(),counts=new Map();
 if(!items.length)return {byRow,matched,counts,suggestions:[]};
 const exact=new Map(items.map(item=>[wishKey(item.name,item.country),item]));
 const loose=new Map();
 for(const item of items){
  const k=folded(item.name,item.country);
  loose.set(k,loose.has(k)?null:item);
 }
 // Only fall back to accent-insensitive matching when no exact spelling exists.
 const countries=new Set(items.map(item=>foldIslandSearch(item.country.trim())));
 const relevant=new Map();
 const candidates=new Map();
 for(const row of rows){
  if(!relevant.has(row[1]))relevant.set(row[1],countries.has(foldIslandSearch(row[1].trim())));
  if(!relevant.get(row[1]))continue;
  const item=exact.get(wishKey(row[0],row[1]));
  if(item){byRow.set(row,item);matched.add(item);continue;}
  const alt=loose.get(folded(row[0],row[1]));
  if(alt)candidates.set(row,alt);
 }
 for(const [row,item] of candidates)if(!matched.has(item))byRow.set(row,item);
 for(const item of byRow.values()){
  matched.add(item);counts.set(item,(counts.get(item)||0)+1);
 }
 return {byRow,matched,counts,suggestions:[]};
}
export function filterWishes(rows,status,byRow,exists){
 if(status==='Requested'||status==='Most wanted'){
  const wanted=rows.filter(row=>byRow.has(row)&&!exists(row));
  if(status==='Most wanted')wanted.sort((a,b)=>byRow.get(b).votes-byRow.get(a).votes);
  return wanted;
 }
 if(status==='Not requested')return rows.filter(row=>!exists(row)&&!byRow.has(row));
 return rows;
}
