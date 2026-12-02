// Opt-in public Farcaster profile lookup. Authenticated FID only, fixed HTTPS URLs.
// No API key, arbitrary URL, redirects, write operations or provider fallback to paid APIs.
const sources=Object.freeze({
 'hypersnap-v2':{origin:'https://haatz.quilibrium.com',kind:'v2'},
 'hypersnap-v1':{origin:'https://haatz.quilibrium.com',kind:'v1'},
 'pinata-v1':{origin:'https://hub.pinata.cloud',kind:'v1'},
 'standardcrypto-v1':{origin:'https://hub.farcaster.standardcrypto.vc',kind:'v1'}
});
export const matchProfileSources=Object.freeze(Object.keys(sources));
const validFid=(value,fid)=>(typeof value==='number'||typeof value==='string')&&String(value)===String(fid);
const mainnet=n=>n===1||n==='FARCASTER_NETWORK_MAINNET';
const maxBytes=256*1024;
async function boundedJSON(response){
 if(!response.ok)throw Error('Profile provider HTTP '+response.status);
 const length=Number(response.headers.get('content-length')||0);
 if(length>maxBytes)throw Error('Profile response too large');
 if(!response.body)throw Error('Empty response');
 const reader=response.body.getReader(),decoder=new TextDecoder();let size=0,text='';
 try{
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();throw Error('Profile response too large');}text+=decoder.decode(value,{stream:true});}
  return JSON.parse(text+decoder.decode());
 }finally{reader.releaseLock();}
}
export async function fetchMatchProfile(fid,source='hypersnap-v2',fetcher=fetch){
 if(!Number.isSafeInteger(fid)||fid<1||!Object.hasOwn(sources,source))throw Error('Invalid profile request');
 const {origin,kind}=sources[source];
 const read=async(path,params)=>{
  const u=new URL(path,origin);u.search=new URLSearchParams(params).toString();
  const r=await fetcher(u.href,{headers:{accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(8000)});
  return boundedJSON(r);
 };
 let bio='',casts=[];
 if(kind==='v1'){
  const [profile,feed]=await Promise.all([read('/v1/userDataByFid',{fid:String(fid),user_data_type:'USER_DATA_TYPE_BIO',pageSize:'20'}),read('/v1/castsByFid',{fid:String(fid),pageSize:'20',reverse:'true'})]);
  if(!Array.isArray(profile.messages)||!Array.isArray(feed.messages))throw Error('Invalid raw hub response');
  const own=m=>validFid(m?.data?.fid,fid)&&mainnet(m.data.network);
  const ts=m=>Number(m.data.timestamp)||0;
  const records=profile.messages.filter(m=>own(m)&&(m.data.type===11||m.data.type==='MESSAGE_TYPE_USER_DATA_ADD')&&(m.data.userDataBody?.type===3||m.data.userDataBody?.type==='USER_DATA_TYPE_BIO')&&typeof m.data.userDataBody.value==='string').sort((a,b)=>ts(b)-ts(a));
  bio=records[0]?.data.userDataBody.value||'';
  casts=feed.messages.filter(m=>own(m)&&(m.data.type===1||m.data.type==='MESSAGE_TYPE_CAST_ADD')&&typeof m.data.castAddBody?.text==='string').sort((a,b)=>ts(b)-ts(a)).map(m=>m.data.castAddBody.text);
 }else{
  const [profile,feed]=await Promise.all([read('/v2/farcaster/user/bulk/',{fids:String(fid)}),read('/v2/farcaster/feed/user/casts/',{fid:String(fid),limit:'20'})]);
  const user=profile.users?.find(u=>validFid(u.fid,fid));
  if(!user||!Array.isArray(feed.casts))throw Error('Invalid compatible hub response');
  bio=typeof user.profile?.bio?.text==='string'?user.profile.bio.text:'';
  casts=feed.casts.filter(c=>validFid(c.author?.fid,fid)&&typeof c.text==='string').map(c=>c.text);
 }
 return {bio:bio.slice(0,1000),activity:casts.slice(0,20).map(s=>s.slice(0,500)).join('\n').slice(0,4000)};
}
