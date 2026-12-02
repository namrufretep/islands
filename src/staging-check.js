export const PREVIEW_HOST='islands-git-launch-collector-pool-wishlist-namrufretep1.vercel.app';
export const allowedPreview=location=>location.protocol==='https:'&&location.hostname===PREVIEW_HOST;
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
export async function runStagingChecks({request,nonce,now=Date.now,onResult=()=>{}}){
 const unauthenticatedVote={action:'vote',wallet:'0x'+'0'.repeat(39)+'1',nonce,issuedAt:now(),name:'ISLANDS diagnostic nonexistent '+nonce,country:'Diagnostic'};
 const cases=[
  {name:'Public wishlist read',path:'/api/wishlist',code:200,check:x=>Array.isArray(x?.items)},
  {name:'No authenticated wishlist session',path:'/api/wishlist',body:{auth:'status'},code:200,check:x=>x?.wallet===null},
  {name:'Malformed signature rejected',path:'/api/wishlist',body:{auth:'verify',signature:'invalid'},code:401,check:x=>x?.error==='Sign-in challenge missing or invalid.'},
  {name:'Anonymous vote rejected',path:'/api/wishlist',body:unauthenticatedVote,code:401,check:x=>['Sign in to the wishlist first.','Wishlist session expired or wallet changed. Please sign in again.'].includes(x?.error)},
  {name:'Unsigned moderation rejected',path:'/api/wishlist-admin',body:{action:'list',wallet:'0xfc5708cb64604dcf6f62de5d63a051ed577e10c1',nonce,issuedAt:now(),key:''},code:400,check:x=>x?.error==='Invalid or expired creator request.'}
 ];
 const results=[];
 for(const test of cases){
  let status=null,pass=false,detail='';
  try{
   const options={cache:'no-store',credentials:'same-origin',redirect:'manual',signal:AbortSignal.timeout(15000)};
   if(test.body)Object.assign(options,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(test.body)});
   const response=await request(test.path,options);status=response.status;
   if(response.type==='opaqueredirect'||status===0)detail='Preview authentication redirect. Open in Safari and sign in to Vercel.';
   else if(status!==test.code)detail='Unexpected HTTP status.';
   else{
    const body=await response.json();pass=test.check(body);
    if(!pass)detail=test.body?.auth==='status'&&body?.wallet?'An active wishlist session exists. Sign out of the wishlist and retry.':'Unexpected API response.';
   }
  }catch(e){detail=e?.name==='TimeoutError'||e?.name==='AbortError'?'Request timed out.':status===null?'Browser network request failed. Check Preview login and open in Safari.':'Response was not valid JSON.';}
  const result={name:test.name,expected:test.code,status,pass,detail};
  results.push(result);onResult(result);
  if(!pass)break; // Fail closed; do not continue if a prerequisite fails.
 }
 return results;
}
export const diagnosticNonce=()=>hex(crypto.getRandomValues(new Uint8Array(16)));
