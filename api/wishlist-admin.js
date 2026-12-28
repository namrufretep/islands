import {requestSigningDomain} from '../server/wishlist-signing-domain.js';
import {createPublicClient,http,verifyMessage} from 'viem';
import {base} from 'viem/chains';
import {moderationMessage,normalizeModeration} from '../src/wishlist-moderation.js';
import {validWishTime} from '../src/wishlist.js';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST')return res.status(405).end();
 if(process.env.ISLANDS_WISHLIST_ENABLED?.trim()!=='true')return res.status(503).json({error:'Wishlist is not open yet.'});
 let p,signature,domain;try{
  domain=requestSigningDomain(req);
  const body=typeof req.body==='string'?JSON.parse(req.body):req.body;
  if(!body||JSON.stringify(body).length>12000)throw Error();
  p=normalizeModeration(body);signature=body.signature;
  if(!validWishTime(p.issuedAt)||typeof signature!=='string'||!/^0x(?:[0-9a-f]{2}){1,4096}$/i.test(signature))throw Error();
 }catch{return res.status(400).json({error:'Invalid or expired creator request.'});}
 try{
  const args={address:p.wallet,message:moderationMessage(p,domain),signature};
  let valid=false;try{valid=await verifyMessage(args);}catch{}
  if(!valid&&process.env.ISLANDS_BASE_RPC_A){
   const client=createPublicClient({chain:base,transport:http(process.env.ISLANDS_BASE_RPC_A,{timeout:5000,retryCount:0})});
   if(await client.getChainId()===8453)valid=await client.verifyMessage(args);
  }
  if(!valid)return res.status(401).json({error:'Creator signature could not be verified.'});
  const url=new URL(process.env.ISLANDS_WISHLIST_DB_URL),secret=process.env.ISLANDS_WISHLIST_SERVICE_KEY?.trim();
  if(!secret||url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname!=='/')throw Error();
  const r=await fetch(url.origin+'/rest/v1/rpc/islands_wishlist_moderate',{method:'POST',headers:{apikey:secret,Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify({p_action:p.action,p_wallet:p.wallet,p_nonce:p.nonce,p_issued_at:p.issuedAt,p_key:p.key}),signal:AbortSignal.timeout(10000),redirect:'error'});
  if(!r.ok)throw Error();
  const items=await r.json();if(!Array.isArray(items))throw Error();
  return res.status(200).json({items});
 }catch{return res.status(409).json({error:'Moderation unavailable or request already used.'});}
}
