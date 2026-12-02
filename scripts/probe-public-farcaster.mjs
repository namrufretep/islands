import {fetchMatchProfile,matchProfileSources} from '../server/island-match-profile.js';
const selected=process.argv.slice(2);
const sources=selected.length?selected:matchProfileSources;
let successes=0;
for(const source of sources){
 try{
  // Fixed public protocol account used solely as a connectivity fixture; never log text.
  const data=await fetchMatchProfile(1,source);
  if(!data.bio&&!data.activity)throw Error('No usable profile text');
  console.log(JSON.stringify({source,status:'PASS',bioLength:data.bio.length,activityLength:data.activity.length}));
  successes++;
 }catch(error){console.log(JSON.stringify({source,status:'UNAVAILABLE',error:String(error.message).slice(0,150)}));}
}
if(successes===0)process.exitCode=1;
