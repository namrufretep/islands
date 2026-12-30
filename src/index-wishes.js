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
 const candidates=new Map(),legacyCounts=new Map();
 for(const row of rows){
  if(!relevant.has(row[1]))relevant.set(row[1],countries.has(foldIslandSearch(row[1].trim())));
  if(!relevant.get(row[1]))continue;
  const specific=row[5]&&exact.get(wishKey(indexWishName(row),row[1]));
  const legacy=exact.get(wishKey(row[0],row[1]));
  if(legacy&&row[5])legacyCounts.set(legacy,(legacyCounts.get(legacy)||0)+1);
  const item=specific||legacy;
  if(item){byRow.set(row,item);matched.add(item);continue;}
  const alt=loose.get(folded(row[0],row[1]));
  if(alt)candidates.set(row,alt);
 }
 for(const [row,item] of candidates)if(!matched.has(item))byRow.set(row,item);
 for(const item of byRow.values()){
  matched.add(item);counts.set(item,(counts.get(item)||0)+1);
 }
 const ambiguous=new Set(),places=new Map();
 // Never distribute one legacy name-only request over several source IDs.
 for(const [item,n] of legacyCounts)if(n>1)ambiguous.add(item);
 for(const [row,item] of byRow){
  if(row[5]&&counts.get(item)>1)ambiguous.add(item);
 }
 for(const [row,item] of byRow){
  if(ambiguous.has(item)){byRow.delete(row);matched.delete(item);}
  else if(row[5])places.set(item,placeLabel(row));
 }
 return {byRow,matched,counts,ambiguous,places,suggestions:[]};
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

 // GeoNames FI.zip, CC BY 4.0. Sorted numeric ID deltas and locality indices in base 36.
export function finnishPlaces([labels,encoded]){
 let id=0;
 const result=new Map();
 for(const pair of encoded.split(',')){
  const [delta,key]=pair.split('.');
  id+=parseInt(delta,36);
  result.set('geonames:'+id,labels[parseInt(key,36)]);
 }
 return result;
}
export function indexWishName(row){
 const id=/^geonames:(\d+)$/.exec(row[5]);
 if(!id)return row[0];
 const suffix=' · GeoNames '+id[1];
 return row[0].normalize('NFKC').slice(0,100-suffix.length).trimEnd()+suffix;
}
export function placeLabel(row){
 return [row[1],row[2]==='Region not recorded'?'':row[2],row[3].toFixed(5)+', '+row[4].toFixed(5)].filter(Boolean).join(' · ');
}
