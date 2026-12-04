import {privateKeyToAccount} from 'viem/accounts';
import {getAddress} from 'viem';
export const EXPECTED_SIGNER=getAddress('0x74276eeeb92f1bc63f3ae7289e4041c61ba781b4');
export function signerStatus(env,expected=EXPECTED_SIGNER){
 if(env.VERCEL_ENV!=='production')return {ready:false,reason:'production_only'};
 const value=env.ISLANDS_FLEXIBLE_SIGNER_PRIVATE_KEY;
 if(typeof value!=='string'||!value.trim())return {ready:false,reason:'missing_secret'};
 const trimmed=value.trim();
 if(!/^(?:0x)?[0-9a-f]{64}$/i.test(trimmed))return {ready:false,reason:'invalid_secret_format'};
 const normalized='0x'+trimmed.replace(/^0x/i,'');
 try{
  const derived=privateKeyToAccount(normalized).address;
  if(derived.toLowerCase()!==expected.toLowerCase())return {ready:false,reason:'address_mismatch'};
  return {ready:true,signer:derived,scope:'public_identity_only',mintActivation:false};
 }catch{return {ready:false,reason:'invalid_secret'};}
}
export default function handler(req,res){
 res.setHeader('Cache-Control','no-store, private, max-age=0');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ready:false,reason:'method_not_allowed'});}
 // No signatures, no user-controlled input, no logging or secret disclosure.
 return res.status(200).json(signerStatus(process.env));
}
