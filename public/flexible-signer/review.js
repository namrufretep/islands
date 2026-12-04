const button=document.getElementById('check'),status=document.getElementById('status');
const expected='0x74276eEeB92F1bc63f3ae7289e4041C61bA781B4'.toLowerCase();
button.onclick=async()=>{button.disabled=true;status.textContent='Checking production signer…';try{
 const r=await fetch('/api/flexible-signer-status',{cache:'no-store',headers:{Accept:'application/json'},signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('HTTP '+r.status);
 const j=await r.json();
 if(j.ready===true&&typeof j.signer==='string'&&j.signer.toLowerCase()===expected&&j.scope==='public_identity_only'&&j.mintActivation===false){status.textContent='MATCH — Production signer confirmed.\n'+j.signer+'\nNo mint activated.';}
 else{const reasons={production_only:'Production deployment required.',missing_or_invalid_secret:'Production secret missing or invalid.',missing_secret:'Production secret is missing.',invalid_secret_format:'Production secret has an invalid format.',address_mismatch:'Stored secret does not match expected signer.',invalid_secret:'Invalid production secret.'};status.textContent='NOT VERIFIED — '+(Object.hasOwn(reasons,j.reason)?reasons[j.reason]:'Unexpected API response.');}
 }catch(e){status.textContent='Check failed: '+(e.message||'Network error')+'. No transaction sent.';}finally{button.disabled=false;}};
