import {createClient} from '@farcaster/quick-auth';
import {fetchMatchProfile} from '../server/island-match-profile.js';
const client=createClient();
// Disabled until distributed rate limiting and real-device sign-in are reviewed.
// Do not treat this per-instance throttle as a global quota guarantee.
const recent=new Map();
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='POST')return res.status(405).end();
 const key=process.env.ISLANDS_NEYNAR_API_KEY;
 if(process.env.ISLANDS_MATCH_PROFILE_ENABLED!=='true'||!key)return res.status(503).json({error:'Automatic Farcaster import is not enabled yet.'});
 if(req.headers.origin!=='https://islands-kappa.vercel.app')return res.status(403).end();
 const auth=req.headers.authorization;
 if(typeof auth!=='string'||!/^Bearer [A-Za-z0-9._-]{1,8192}$/.test(auth))return res.status(401).end();
 let fid;
 try{const p=await client.verifyJwt({token:auth.slice(7),domain:'islands-kappa.vercel.app'});fid=Number(p.sub);if(!Number.isSafeInteger(fid)||fid<1)throw Error();}catch{return res.status(401).end();}
 const now=Date.now();for(const [id,t] of recent)if(now-t>=60000)recent.delete(id);
 if(recent.has(fid)||recent.size>=500)return res.status(429).json({error:'Please try again later.'});
 recent.set(fid,now);
 try{return res.status(200).json(await fetchMatchProfile(fid,key));}catch{return res.status(502).json({error:'Public profile unavailable.'});}
}
