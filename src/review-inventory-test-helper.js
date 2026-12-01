// Historical inventory is the fixed floor; additions are authorized only by the staged geographic review manifest.
import {readFileSync,existsSync} from 'node:fs';
const path=new URL('../data/collections/next-000317-000418/review/geography-validation.json',import.meta.url);
const next=new URL('../data/collections/next-000419-000444/review/geography-validation.json',import.meta.url);
const gaps=new URL("../data/collections/missing-13-20261201/review/geography-validation.json",import.meta.url);
const gaps2=new URL("../data/collections/missing-13-20261201/review-second/geography-validation.json",import.meta.url);
const gaps3=new URL("../data/collections/missing-13-20261201/review-third/geography-validation.json",import.meta.url);
const gaps4=new URL("../data/collections/missing-13-20261201/review-final/geography-validation.json",import.meta.url);
export const additions=[path,next,gaps,gaps2,gaps3,gaps4].flatMap(p=>existsSync(p)?JSON.parse(readFileSync(p,'utf8')):[]);
export const baselineIslands=316;
export const expectedIslands=baselineIslands+additions.length;
export const expectedEditions=2*expectedIslands;
export const addedAliases=new Set(additions.flatMap(c=>[c.source_id,...(c.source_aliases||[])]));
