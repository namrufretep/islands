// Historical inventory is the fixed floor; additions are authorized only by the staged geographic review manifest.
import {readFileSync,existsSync} from 'node:fs';
const path=new URL('../data/collections/next-000317-000418/review/geography-validation.json',import.meta.url);
const next=new URL('../data/collections/next-000419-000444/review/geography-validation.json',import.meta.url);
const gaps=new URL("../data/collections/missing-13-20261201/review/geography-validation.json",import.meta.url);
const gaps2=new URL("../data/collections/missing-13-20261201/review-second/geography-validation.json",import.meta.url);
const gaps3=new URL("../data/collections/missing-13-20261201/review-third/geography-validation.json",import.meta.url);
const gaps4=new URL("../data/collections/missing-13-20261201/review-final/geography-validation.json",import.meta.url);
const composed=new URL('../data/collections/next-000445-000474/review/geography-validation.json',import.meta.url);
const bold=new URL('../data/collections/next-000475-000504/review/geography-validation.json',import.meta.url);
const worldMinerals=new URL('../data/collections/next-000505-000529/review/geography-validation.json',import.meta.url);
const originalAdditions=[path,next,gaps,gaps2,gaps3,gaps4,composed,bold,worldMinerals].flatMap(p=>existsSync(p)?JSON.parse(readFileSync(p,'utf8')):[]);
const revision=new URL('../data/collections/deception-000400-revision/geography-validation.json',import.meta.url);
const revisions=existsSync(revision)?JSON.parse(readFileSync(revision,'utf8')):[];
for(const c of revisions){
 const previous=originalAdditions.find(x=>x.id===c.id);
 if(!previous||c.id!=='000400'||previous.name!==c.name||previous.source_id!==c.source_id||JSON.stringify(previous.source_aliases)!==JSON.stringify(c.source_aliases))throw Error('Invalid geographic revision identity');
 if(!(c.coastline_points>previous.coastline_points&&c.area_km2>60&&c.area_km2<150))throw Error('Invalid revised coastline evidence');
}
export const additions=originalAdditions.map(c=>revisions.find(r=>r.id===c.id)||c);
export const baselineIslands=316;
export const expectedIslands=baselineIslands+additions.length;
export const expectedEditions=2*expectedIslands;
// External shoreline identities are provenance, not aliases in the GeoNames index.
const indexIds=new Set(JSON.parse(readFileSync(new URL('../public/data/world-islands.json',import.meta.url),'utf8')).map(r=>r.sourceId));
export const addedAliases=new Set(additions.flatMap(c=>[c.source_id,...(c.source_aliases||[])].filter(id=>Number(c.id)<=504||indexIds.has(id))));
