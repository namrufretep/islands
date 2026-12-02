import {createHash,randomBytes} from 'node:crypto';
import {createWishlistLogin} from '../src/wishlist-login.js';
export const CHALLENGE='__Host-islands-wish-challenge',SESSION='__Host-islands-wish-session';
export const newToken=()=>randomBytes(32).toString('hex');
export const tokenHash=token=>createHash('sha256').update(token).digest('hex');
export function readToken(req,name){
 const cookies=typeof req.headers?.cookie==='string'?req.headers.cookie.split(';').map(x=>x.trim()):[];
 const matches=cookies.filter(x=>x.startsWith(name+'='));
 if(matches.length!==1)return null;
 const token=matches[0].slice(name.length+1);
 return /^[0-9a-f]{64}$/.test(token)?token:null;
}
export function cookie(name,value,maxAge){
 return name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+maxAge;
}
export function loginMessage(domain,row){
 const issuedAt=new Date(Number(row.issued_ms));
 return createWishlistLogin(domain,row.wallet,row.nonce,issuedAt);
}
