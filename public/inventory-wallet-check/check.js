import {inspectBatchCapability} from './probe.js';
const button=document.getElementById('check'), status=document.getElementById('status');
let revision=0;
button.addEventListener('click',async()=>{
 const current=++revision;button.disabled=true;status.textContent='Reading wallet account, chain and batch capability…';
 try{
  const result=await inspectBatchCapability(window.ethereum);
  if(current===revision)status.textContent='Atomic batch status: '+result.status+'\n'+result.reason+'\nNo transaction or account upgrade requested.';
 }catch(e){if(current===revision)status.textContent='BLOCKED: '+e.message;}
 finally{button.disabled=false;}
});
for(const event of ['accountsChanged','chainChanged'])window.ethereum?.on?.(event,()=>{revision++;status.textContent='Wallet changed. Check again.';});
