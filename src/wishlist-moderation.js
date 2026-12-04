import {signingDomain} from './wishlist-signing-domain.js';
import {CREATOR_ADDRESS} from './launch-config.js';
export function normalizeModeration(p){
 if(!p||!['list','approve','reject'].includes(p.action)||typeof p.wallet!=='string'||p.wallet.toLowerCase()!==CREATOR_ADDRESS.toLowerCase()||typeof p.nonce!=='string'||!/^[0-9a-f]{32}$/.test(p.nonce)||!Number.isSafeInteger(p.issuedAt)||typeof p.key!=='string'||p.key.length>500||(p.action==='list'?p.key!=='':!p.key))throw Error('Invalid creator moderation request');
 return {action:p.action,wallet:CREATOR_ADDRESS.toLowerCase(),nonce:p.nonce,issuedAt:p.issuedAt,key:p.key};
}
export function moderationMessage(payload,domain){
 const p=normalizeModeration(payload);
 return ['ISLANDS Wishlist Moderation — signature only','Domain: '+signingDomain(domain),'Chain: Base (8453)','No payment, approval or transaction.','Action: '+p.action,'Creator: '+p.wallet,'Wish key: '+JSON.stringify(p.key),'Nonce: '+p.nonce,'Issued at: '+p.issuedAt].join('\n');
}
