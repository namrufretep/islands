import {allowedPreview,runStagingChecks,diagnosticNonce} from './staging-check.js';
const button=document.querySelector('#run'),status=document.querySelector('#status'),results=document.querySelector('#results');
if(!allowedPreview(location))status.textContent='Unavailable outside the approved preview domain.';
else{
 button.disabled=false;status.textContent='Ready. No wallet connection needed.';
 button.onclick=async()=>{
  button.disabled=true;results.replaceChildren();status.textContent='Running checks…';
  try{
   const checks=await runStagingChecks({request:(path,options)=>window.fetch(path,options),nonce:diagnosticNonce(),onResult:r=>{
    const li=document.createElement('li');li.className=r.pass?'pass':'fail';
    li.textContent=(r.pass?'PASS':'FAIL')+' · '+r.name+' · HTTP '+(r.status??'unavailable')+' (expected '+r.expected+')'+(r.detail?' · '+r.detail:'');results.append(li);
   }});
   status.textContent=checks.length===5&&checks.every(r=>r.pass)?'5/5 checks passed. Unauthenticated wishlist access checks passed for these routes.':'Stopped at failed check. Do not enable wishlist in production.';
  }catch{status.textContent='Checks unavailable. Please try again.';}
  finally{button.disabled=false;}
 };
}
