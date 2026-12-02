import {requestSigningDomain} from '../server/wishlist-signing-domain.js';
import {createPublicClient,http,verifyMessage} from 'viem';
import {base} from 'viem/chains';
import {normalizeWish,wishlistMessage,validWishTime} from '../src/wishlist.js';

function config(){
 if(process.env.ISLANDS_WISHLIST_ENABLED!=='true')return null;
 const url=process.env.ISLANDS_WISHLIST_DB_URL, secret=process.env.ISLANDS_WISHLIST_SERVICE_KEY;
 if(!url||!secret)return null;
 const parsed=new URL(url);
 if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.search||parsed.hash)return null;
 return {url:parsed.origin,secret};
}
async function rpc(db,name,body){
 const r=await fetch(db.url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:db.secret,Authorization:'Bearer '+db.secret,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 if(!r.ok){const e=new Error('Database rejected request');e.status=r.status;throw e;}return r.json();
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(!['GET','POST'].includes(req.method))return res.status(405).end();
 let db;try{db=config()}catch{}
 if(!db)return res.status(503).json({error:'Wishlist is not open yet.'});
 if(req.method==='GET'){
  try{return res.status(200).json({items:await rpc(db,'islands_wishlist_list',{})});}catch{return res.status(502).json({error:'Wishlist unavailable.'});}
 }
 let p,signature,domain;try{
  domain=requestSigningDomain(req);
  const body=typeof req.body==='string'?JSON.parse(req.body):req.body;
  if(!body||JSON.stringify(body).length>12000)throw Error();
  p=normalizeWish(body);signature=body.signature;
  if(!validWishTime(p.issuedAt)||typeof signature!=='string'||!/^0x(?:[0-9a-f]{2}){1,4096}$/i.test(signature))throw Error();
 }catch{return res.status(400).json({error:'Invalid or expired request.'});}
 try{
  const args={address:p.wallet,message:wishlistMessage(p,domain),signature};
  let valid=false;
  try{valid=await verifyMessage(args);}catch{}
  if(!valid&&process.env.ISLANDS_BASE_RPC_A){
   const client=createPublicClient({chain:base,transport:http(process.env.ISLANDS_BASE_RPC_A,{timeout:5000,retryCount:0})});
   if(await client.getChainId()===8453)valid=await client.verifyMessage(args);
  }
  if(!valid)return res.status(401).json({error:'Wallet signature could not be verified.'});
  const result=await rpc(db,'islands_wishlist_write',{p_action:p.action,p_wallet:p.wallet,p_nonce:p.nonce,p_issued_at:p.issuedAt,p_key:p.key,p_name:p.name,p_country:p.country});
  return res.status(200).json({result});
 }catch{return res.status(409).json({error:'Request not accepted. It may already be used, unavailable, or rate limited.'});}
}
