// Display-only resolution; never used for ownership, permissions or payments.
const valid=a=>typeof a==='string'&&/^0x[0-9a-f]{40}$/i.test(a);
export function resolveVerifiedUsername(users,address){if(!Array.isArray(users))return null;const matching=users.filter(u=>[u.custody_address,...(Array.isArray(u.verified_addresses?.eth_addresses)?u.verified_addresses.eth_addresses:[])].some(a=>valid(a)&&a.toLowerCase()===address));if(matching.length!==1)return null;const name=matching[0].username;return typeof name==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,62}$/.test(name)?name:null;}
export default async function handler(req,res){if(req.method!=='GET')return res.status(405).end();if(!valid(req.query.address))return res.status(400).end();const address=req.query.address.toLowerCase();const key=process.env.NEYNAR_API_KEY;if(!key)return res.status(503).json({error:'Name lookup not configured'});try{const r=await fetch('https://api.neynar.com/v2/farcaster/user/bulk-by-address?'+new URLSearchParams({addresses:address}),{headers:{'x-api-key':key},redirect:'error',signal:AbortSignal.timeout(6000)});if(!r.ok)throw Error();const data=await r.json();const username=resolveVerifiedUsername(data[address],address);res.setHeader('Cache-Control','public, max-age=60, s-maxage=300');return res.json({address,username});}catch{return res.status(502).json({error:'Name lookup unavailable'});}}

// NEYNAR_API_KEY is configured as a server-only Vercel environment variable.

// Redeployment after correcting the server environment variable name.
