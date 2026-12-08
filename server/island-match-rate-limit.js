import {createHmac} from 'node:crypto';
export async function takeMatchSlot(fid,env=process.env,fetcher=fetch){
 if(!Number.isSafeInteger(fid)||fid<1)throw Error('Invalid authenticated FID');
 const secret=env.ISLANDS_WISHLIST_SERVICE_KEY;
 const url=new URL(env.ISLANDS_WISHLIST_DB_URL||'');
 if(!secret||url.protocol!=='https:'||!url.hostname.endsWith('.supabase.co')||url.username||url.password||url.port||url.search||url.hash||url.pathname!=='/')throw Error('Rate limiter not configured');
 const subject=createHmac('sha256',secret).update('islands:match:v1:'+fid).digest('hex');
 const r=await fetcher(url.origin+'/rest/v1/rpc/islands_match_take_slot',{method:'POST',headers:{apikey:secret,Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify({p_subject_hash:subject}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});
 if(!r.ok)throw Error('Rate limiter unavailable');
 const allowed=await r.json();if(typeof allowed!=='boolean')throw Error('Invalid rate limit response');
 return allowed;
}
