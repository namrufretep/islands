import {signingDomain} from './wishlist-signing-domain.js';
// Shared signing format; no transaction, approval or token transfer is requested.
const walletPattern=/^0x[0-9a-f]{40}$/i;
const noncePattern=/^[0-9a-f]{32}$/;
const titlePattern=/^[\p{L}\p{M}\p{N} .,'’ʻ‘()\-–·]+$/u;
export function normalizeWishText(value,max=100){
 if(typeof value!=='string')throw Error('Invalid island details');
 const text=value.normalize('NFKC').trim().replace(/\s+/gu,' ');
 if(!text||text.length>max||!titlePattern.test(text))throw Error('Invalid island details');
 return text;
}
export function normalizeWish(payload){
 if(!payload||typeof payload!=='object'||!['request','vote','withdraw'].includes(payload.action)||!walletPattern.test(payload.wallet||'')||!noncePattern.test(payload.nonce||'')||!Number.isSafeInteger(payload.issuedAt))throw Error('Invalid request');
 const name=normalizeWishText(payload.name),country=normalizeWishText(payload.country);
 const key=JSON.stringify([name.toLowerCase(),country.toLowerCase()]);
 return {action:payload.action,wallet:payload.wallet.toLowerCase(),nonce:payload.nonce,issuedAt:payload.issuedAt,name,country,key};
}
export function wishlistMessage(payload,domain){
 const p=normalizeWish(payload);
 return ['ISLANDS Wishlist — signature only','Domain: '+signingDomain(domain),'Chain: Base (8453)','No payment, approval or transaction.','Action: '+p.action,'Wallet: '+p.wallet,'Island: '+p.name,'Country or territory: '+p.country,'Nonce: '+p.nonce,'Issued at: '+p.issuedAt].join('\n');
}
export function validWishTime(issuedAt,now=Date.now()){return Number.isSafeInteger(issuedAt)&&issuedAt<=now+30000&&issuedAt>=now-300000;}
