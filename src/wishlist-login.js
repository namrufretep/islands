import {getAddress} from 'viem';
import {createSiweMessage,parseSiweMessage} from 'viem/siwe';
import {signingDomain} from './wishlist-signing-domain.js';
export const LOGIN_STATEMENT='Sign in to the ISLANDS wishlist for 30 minutes. No payment or token permission.';
export function createWishlistLogin(domain,wallet,nonce,issuedAt){
 return createSiweMessage({domain:signingDomain(domain),address:getAddress(wallet),
 statement:LOGIN_STATEMENT,uri:'https://'+domain+'/',version:'1',chainId:8453,nonce,
 issuedAt,expirationTime:new Date(issuedAt.getTime()+1800000)});
}
// Never forward an arbitrary server response to personal_sign. Reconstruct the
// exact allowed SIWE message, including the wallet, origin, purpose and lifetime.
export function validateWishlistLogin(message,{domain,wallet,now=Date.now()}){
 if(typeof message!=='string'||message.length>2000)throw Error('Invalid wishlist login challenge.');
 try{
  const p=parseSiweMessage(message),issued=p.issuedAt?.getTime();
  if(p.domain!==domain||p.address?.toLowerCase()!==wallet.toLowerCase()||
   !/^[0-9a-f]{32}$/.test(p.nonce||'')||!Number.isFinite(issued)||
   issued>now+30000||issued<now-300000||message!==createWishlistLogin(domain,wallet,p.nonce,new Date(issued)))
    throw Error();
  return message;
 }catch{throw Error('Wishlist login challenge does not match this wallet or website. Do not sign.');}
}
