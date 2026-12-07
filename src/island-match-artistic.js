// Artistic recommendations, not psychological inference or geographic predictions.
// The same geographic facts and symbolic palette apply whether an NFT exists or not.
const words=s=>new Set(String(s||'').normalize('NFC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)||[]);
const knownArea=g=>Number.isFinite(g.area)&&g.area>0;
const small=g=>knownArea(g)&&g.area<=10;
const large=g=>knownArea(g)&&g.area>=1000;
const fresh=g=>/freshwater|fresh water/i.test(g.water||'')||/lake island|river island/i.test(g.type||'');
const marine=g=>/saltwater|marine|coastal/i.test(g.water||'')||/ocean island|sea island/i.test(g.type||'');
const themes=[
 {key:'music & composition',words:'music musician violin violinist piano composer composition concert classical orchestra quartet musik geige komponist konzert musique violon musique классика музыка скрипка композитор',test:small,reason:'Your musical interests inspired a miniature-composition metaphor: this island has a recorded area of at most 10 km².'},
 {key:'artistic miniature',words:'art artist artwork design creative painting drawing photography nft poetry illustration kunst künstler design zeichnen kunstwerk искусство художник рисунок',test:small,reason:'Your creative interests inspired a miniature-canvas metaphor, using the island’s recorded compact area.'},
 {key:'building & structure',words:'code coding builder build building developer software tech technology crypto ethereum base farcaster programming blockchain entwickeln programmieren technologie разработка технологии',test:large,reason:'Your building or technology interests inspired an expansive-structure metaphor, using the island’s recorded area of at least 1,000 km².'},
 {key:'nature & water',words:'nature forest garden hiking landscape wildlife outdoors mountain natur wald wandern landschaft природа лес',test:fresh,reason:'Your nature interests inspired a water-and-landscape association with its recorded freshwater setting.'},
 {key:'journeys & exploration',words:'travel explore exploration adventure sailing ocean sea surfing diving journey reisen segeln abenteuer entdecken путешествие море',test:marine,reason:'Your exploration interests align artistically with its recorded marine setting.'}
].map(t=>({...t,words:new Set(t.words.split(' '))}));
const paletteKeys=new Set(['blue','green','red','purple','orange','neutral']);
function signalWeights(text){
 const set=words(text);
 return themes.map(t=>({...t,weight:Math.min(3,[...t.words].filter(w=>set.has(w)).length)})).filter(t=>t.weight>0);
}
// These are design associations only, not observed island colors or climate.
function symbolicColors(g){
 const colors=new Set();
 if(Number.isFinite(g.latitude)&&Math.abs(g.latitude)<=90){
  const lat=Math.abs(g.latitude);
  if(lat>=66.562){colors.add('neutral');colors.add('blue');}
  else if(lat<=23.438){colors.add('orange');colors.add('red');}
  else {colors.add('green');colors.add('purple');}
 }
 if(marine(g))colors.add('blue');
 if(fresh(g))colors.add('green');
 if(small(g))colors.add('neutral');
 return colors;
}
export function prepareWorldSignals(bio,activity,palette){
 const b=signalWeights(bio),a=signalWeights(activity),p=[...new Set(palette)].filter(c=>paletteKeys.has(c));
 return {b,a,p,bTotal:b.reduce((n,t)=>n+t.weight,0),aTotal:a.reduce((n,t)=>n+t.weight,0)};
}
export function artisticWorldScore(g,s){
 if(!g)return {score:0,contributions:[],reasons:[]};
 const contributions=[],reasons=[];
 const add=(key,weight,reason)=>{if(weight>0){contributions.push({key,weight});if(!reasons.includes(reason))reasons.push(reason);}};
 for(const [rules,total,max,label] of [[s.a,s.aTotal,45,'Recent casts'],[s.b,s.bTotal,30,'Profile interests']]){
  if(total)for(const t of rules)if(t.test(g))add(t.key,max*t.weight/total,label+': '+t.reason);
 }
 if(s.p.length){
  const c=symbolicColors(g),hits=s.p.filter(p=>c.has(p));
  if(hits.length)add('symbolic palette',15*hits.length/s.p.length,'Profile image colors ('+hits.join(', ')+') match an imagined design palette associated with the recorded geography; these are not actual island colors.');
 }
 return {score:contributions.reduce((n,x)=>n+x.weight,0),contributions,reasons};
}
