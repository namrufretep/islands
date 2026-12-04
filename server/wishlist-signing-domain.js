import {signingDomain} from '../src/wishlist-signing-domain.js';
// Vercel injects deployment and branch hostnames at runtime. Never trust a body
// field, forwarded host, arbitrary vercel.app suffix, or Origin by itself.
export function requestSigningDomain(req,env=process.env){
 const host=signingDomain(req.headers?.host);
 const known=env.VERCEL_ENV==='preview'?[env.VERCEL_URL,env.VERCEL_BRANCH_URL]:
  env.VERCEL_ENV==='production'?['islands-kappa.vercel.app',env.VERCEL_URL,env.VERCEL_PROJECT_PRODUCTION_URL]:[];
 if(!known.includes(host)||req.headers?.origin!=='https://'+host)throw Error('Request domain does not match this deployment.');
 return host;
}
