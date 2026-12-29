import {mapReference} from '../src/wish-map.js';
import {requestSigningDomain} from '../server/wishlist-signing-domain.js';
import {CHALLENGE,SESSION,newToken,tokenHash,readToken,cookie,loginMessage} from '../server/wishlist-siwe.js';
import {createPublicClient,http,verifyMessage} from 'viem';
import {base} from 'viem/chains';
import {normalizeWish,validWishTime} from '../src/wishlist.js';
function config(){
 if(process.env.ISLANDS_WISHLIST_ENABLED?.trim()!=='true')return null;
 const url=process.env.ISLANDS_WISHLIST_DB_URL, secret=process.env.ISLANDS_WISHLIST_SERVICE_KEY?.trim();
 if(!url||!secret)return null;
 const parsed=new URL(url);
 if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.search||parsed.hash||parsed.pathname!=='/')return null;
 return {url:parsed.origin,secret};
}
async function rpc(db,name,body){
 const r=await fetch(db.url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:db.secret,Authorization:'Bearer '+db.secret,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000),redirect:'error'});
 if(!r.ok)throw Error('Database rejected request');return r.json();
}
async function authOp(db,op,token,domain,extra={}){
 return rpc(db,'islands_wishlist_auth_op',{p_op:op,p_hash:tokenHash(token),p_domain:domain,...extra});
}
async function handleAuth(req,res,db,domain,body){
 const challenge=readToken(req,CHALLENGE),session=readToken(req,SESSION);
 if(body.auth==='status'){
  const row=session?await authOp(db,'session',session,domain):null;
  return res.status(200).json({wallet:row?.wallet??null});
 }
 if(body.auth==='logout'){
  if(session)await authOp(db,'logout',session,domain);
  if(challenge)await authOp(db,'logout',challenge,domain);
  res.setHeader('Set-Cookie',[cookie(CHALLENGE,'',0),cookie(SESSION,'',0)]);
  return res.status(200).json({wallet:null});
 }
 if(body.auth==='challenge'){
  if(typeof body.wallet!=='string'||!/^0x[0-9a-f]{40}$/i.test(body.wallet))return res.status(400).json({error:'Invalid wallet.'});
  if(challenge)await authOp(db,'logout',challenge,domain);
  const token=newToken(),row=await authOp(db,'challenge',token,domain,{p_wallet:body.wallet.toLowerCase(),p_nonce:newToken().slice(0,32)});
  const message=loginMessage(domain,row);
  res.setHeader('Set-Cookie',cookie(CHALLENGE,token,300));
  return res.status(200).json({message});
 }
 if(body.auth==='verify'){
  if(!challenge||typeof body.signature!=='string'||!/^0x(?:[0-9a-f]{2}){1,4096}$/i.test(body.signature))return res.status(401).json({error:'Sign-in challenge missing or invalid.'});
  const row=await authOp(db,'challenge_read',challenge,domain);
  if(!row)return res.status(401).json({error:'Sign-in challenge expired.'});
  const args={address:row.wallet,message:loginMessage(domain,row),signature:body.signature};
  let valid=false;try{valid=await verifyMessage(args);}catch{}
  if(!valid&&process.env.ISLANDS_BASE_RPC_A){
   const client=createPublicClient({chain:base,transport:http(process.env.ISLANDS_BASE_RPC_A,{timeout:5000,retryCount:0})});
   if(await client.getChainId()===8453)valid=await client.verifyMessage(args);
  }
  if(!valid)return res.status(401).json({error:'Wallet signature could not be verified.'});
  const token=newToken();
  const result=await authOp(db,'exchange',challenge,domain,{p_new_hash:tokenHash(token)});
  if(!result)return res.status(401).json({error:'Sign-in challenge already used or expired.'});
  if(session)await authOp(db,'logout',session,domain);
  res.setHeader('Set-Cookie',[cookie(CHALLENGE,'',0),cookie(SESSION,token,Math.max(0,Math.floor((Number(result.issued_ms)+1800000-Date.now())/1000)))]);
  return res.status(200).json({wallet:result.wallet});
 }
 return res.status(400).json({error:'Invalid sign-in operation.'});
}
// Include unreviewed requests. Rejected requests are removed by the moderation RPC.
// Fetch counts only, never individual voters or the private moderation queue.
async function publicWishes(db,maps=true){
 const items=[],signal=AbortSignal.timeout(10000);
 for(;;){
  const url=new URL(db.url+'/rest/v1/islands_wishes');
  url.search=new URLSearchParams({select:(maps?'map_url,':'')+'name,country,artwork_id,approved,islands_wish_votes(count)',order:'created_at.desc,key.asc',limit:'500',offset:String(items.length)});
  const response=await fetch(url.href,{headers:{apikey:db.secret,Authorization:'Bearer '+db.secret},signal,redirect:'error'});
  if(maps&&response.status===400)return publicWishes(db,false);
  if(!response.ok)throw Error('Wishlist unavailable');
  const rows=await response.json();
  if(!Array.isArray(rows))throw Error('Invalid wishlist');
  for(const row of rows){
   const votes=row.islands_wish_votes[0]?.count??0;
   const map=mapReference(row.map_url);
   items.push({...(map?{map}:{}),name:row.name,country:row.country,artwork_id:row.artwork_id,approved:row.approved===true,votes:Number(votes)});
  }
  if(rows.length<500)return {maps,items:items.sort((a,b)=>b.votes-a.votes||a.name.localeCompare(b.name))};
 }
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(!['GET','POST'].includes(req.method))return res.status(405).end();
 let db;try{db=config()}catch{}
 if(!db)return res.status(503).json({error:'Wishlist is not open yet.'});
 if(req.method==='GET'){
  try{return res.status(200).json(await publicWishes(db));}catch{return res.status(502).json({error:'Wishlist unavailable.'});}
 }
 let body,domain;try{
  domain=requestSigningDomain(req);
  if(!/^application\/json(?:;|$)/i.test(req.headers?.['content-type']||''))throw Error();
  body=typeof req.body==='string'?JSON.parse(req.body):req.body;
  if(!body||typeof body!=='object'||Array.isArray(body)||JSON.stringify(body).length>12000)throw Error();
 }catch{return res.status(400).json({error:'Invalid request or domain.'});}
 if(body.auth!==undefined){
  try{return await handleAuth(req,res,db,domain,body)}catch{return res.status(503).json({error:'Wishlist sign-in temporarily unavailable.'});}
 }
 let p;try{p=normalizeWish(body);if(!validWishTime(p.issuedAt))throw Error();}catch{return res.status(400).json({error:'Invalid or expired request.'});}
 const token=readToken(req,SESSION);
 if(!token)return res.status(401).json({error:'Sign in to the wishlist first.'});
 try{
  const map=mapReference(body.map);
  if(body.map&&(!map||p.action!=='request'))return res.status(400).json({error:'Invalid Google Maps link.'});
  const result=await rpc(db,map?'islands_wishlist_request_with_map':'islands_wishlist_session_write',{...(map?{p_map_url:map}:{}),p_hash:tokenHash(token),p_domain:domain,p_wallet:p.wallet,p_action:p.action,p_nonce:p.nonce,p_issued_at:p.issuedAt,p_key:p.key,p_name:p.name,p_country:p.country});
  if(result==='unauthorized')return res.status(401).json({error:'Wishlist session expired or wallet changed. Please sign in again.'});
  return res.status(200).json({result});
 }catch{return res.status(409).json({error:'Request not accepted. It may already be used, unavailable, or rate limited.'});}
}
