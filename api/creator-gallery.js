import {createClient} from '@farcaster/quick-auth';
const client=createClient();
// The manifest's custody association pins creator FID 649360. Gallery only;
// no wallet ownership proof, transaction permission, or admin mutation authority.
export const CREATOR_GALLERY_FID=649360;
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='POST')return res.status(405).end();
 if(req.headers.origin!=='https://islands-kappa.vercel.app')return res.status(403).end();
 const auth=req.headers.authorization;
 if(typeof auth!=='string'||!/^Bearer [A-Za-z0-9._-]{1,8192}$/.test(auth))return res.status(401).end();
 let payload;try{payload=await client.verifyJwt({token:auth.slice(7),domain:'islands-kappa.vercel.app'});}catch{return res.status(401).end();}
 if(String(payload.sub)!==String(CREATOR_GALLERY_FID))return res.status(403).end();
 const expiresAt=Math.min(Number(payload.exp)*1000,Date.now()+30*60*1000);
 if(!Number.isFinite(expiresAt)||expiresAt<=Date.now())return res.status(401).end();
 return res.status(200).json({authorized:true,scope:'gallery',expiresAt});
}
