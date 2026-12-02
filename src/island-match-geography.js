// Use only existing catalog facts. Unknown size, coordinates or settlements stay unknown.
export function matchGeography(edition,record,fact,traits){
 const area=Number.isFinite(fact?.area)&&fact.area>0?fact.area:null;
 const latitude=Number.isFinite(record?.[3])&&Math.abs(record[3])<=90?record[3]:null;
 const text=v=>typeof v==='string'&&v.trim()?v.trim():null;
 const i=edition.orientation==='South-Up'?1:0;
 return {...edition,geography:{area,latitude,region:text(traits?.[0])||text(record?.[2]),type:text(traits?.[1]),water:text(traits?.[2]),ocean:text(traits?.[3]),waterbody:text(traits?.[4]),settlement:text(traits?.[9])},artworkColors:[text(traits?.[5+i]),text(traits?.[7+i])].filter(Boolean)};
}
const rules=[
 {id:'freshwater',words:['freshwater','lake','river','seeinsel','flussinsel','süßwasser','lac','rivière','озеро','река'],test:g=>/freshwater|fresh water/i.test(g.water||'')||/lake island|river island/i.test(g.type||''),reason:g=>'The catalog identifies this as a freshwater, lake or river island.'},
 {id:'ocean',words:['ocean','sea','sailing','surf','diving','meer','ozean','segeln','océan','мере','море','океан'],test:g=>/saltwater/i.test(g.water||'')||/ocean island|sea island/i.test(g.type||''),reason:g=>'Its recorded saltwater setting connects with your sea and sailing interests.'},
 {id:'polar',words:['polar','arctic','antarctic','glacier','snow','ice','arktis','antarktis','schnee','eis','арктика','снег','лёд'],test:g=>g.latitude!==null&&Number.isFinite(g.latitude)&&Math.abs(g.latitude)>=66.562,reason:g=>'Its recorded latitude places it within a polar circle.'},
 {id:'tropical',words:['tropical','tropics','tropisch','tropen','équateur','tropiques','тропики'],test:g=>g.latitude!==null&&Number.isFinite(g.latitude)&&Math.abs(g.latitude)<=23.438,reason:g=>'Its recorded latitude places it within the geographic tropics.'},
 {id:'small',words:['tiny','small','miniature','klein','winzig','miniatur','petite','minuscule','маленький','крошечный'],test:g=>Number.isFinite(g.area)&&g.area>0&&g.area<=10,reason:g=>'Its recorded area is '+g.area.toLocaleString('en-US')+' km², matching your interest in small places.'},
 {id:'large',words:['vast','large','immense','expansive','riesig','groß','gigantisch','vaste','огромный'],test:g=>Number.isFinite(g.area)&&g.area>=1000,reason:g=>'Its recorded area is '+g.area.toLocaleString('en-US')+' km², matching your interest in large landscapes.'}
];
const tokenize=s=>new Set(String(s||'').toLowerCase().normalize('NFC').match(/[\p{L}\p{M}\p{N}]+/gu)||[]);
export function geographicSignals(bio,activity){
 const b=tokenize(bio),a=tokenize(activity);
 return rules.map(rule=>({...rule,weight:Math.min(3,rule.words.filter(w=>b.has(w)).length)+Math.min(3,rule.words.filter(w=>a.has(w)).length)*2})).filter(r=>r.weight>0);
}
export function scoreGeography(geography,signals){
 if(!geography)return {score:0,reasons:[]};
 const hits=signals.filter(r=>r.test(geography));
 return {score:hits.reduce((n,r)=>n+Math.min(8,r.weight*2),0),reasons:hits.map(r=>r.reason(geography))};
}
