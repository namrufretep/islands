// Opt-in public Farcaster profile lookup. Authenticated FID only, fixed provider URLs.
export async function fetchMatchProfile(fid,key,fetcher=fetch){
 if(!Number.isSafeInteger(fid)||fid<1||!key)throw Error('Invalid profile request');
 const read=async(path,params)=>{
  const u=new URL(path,'https://api.neynar.com');u.search=new URLSearchParams(params).toString();
  const r=await fetcher(u.href,{headers:{'x-api-key':key,accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw Error('Profile provider unavailable');return r.json();
 };
 const [profile,feed]=await Promise.all([read('/v2/farcaster/user/bulk/',{fids:String(fid)}),read('/v2/farcaster/feed/user/casts/',{fid:String(fid),limit:'20'})]);
 const user=profile.users?.find(u=>u.fid===fid);
 if(!user||!Array.isArray(feed.casts))throw Error('Invalid provider response');
 const bio=typeof user.profile?.bio?.text==='string'?user.profile.bio.text.slice(0,1000):'';
 const activity=feed.casts.filter(c=>c.author?.fid===fid&&typeof c.text==='string').slice(0,20).map(c=>c.text.slice(0,500)).join('\n').slice(0,4000);
 return {bio,activity};
}
