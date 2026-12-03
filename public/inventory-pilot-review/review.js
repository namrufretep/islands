import {exactPilotCalls,verifyPilotCalls,COLLECTION} from './pilot.js';
import {inspectBatchCapability} from '../inventory-wallet-check/probe.js';
const $=id=>document.getElementById(id);
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
const calls=exactPilotCalls();
const names=['Register edition','Set Subantarctic region','Enable shared random eligibility','Set direct offer at 750,000 KEY'];
(async()=>{
 try{
  await verifyPilotCalls(calls,sha);
  $('digestStatus').textContent='PASS · exact eight reviewed calls · zero ETH value';
  for(let i=0;i<calls.length;i++){
   const li=document.createElement('li');
   li.textContent='Token '+(Math.floor(i/4)+1)+' · '+names[i%4]+' · '+calls[i].data.slice(0,10);
   $('calls').append(li);
  }
  $('details').textContent=JSON.stringify(calls,null,2);$('check').disabled=false;
 }catch(e){$('digestStatus').textContent='BLOCKED: '+e.message;}
})();
$('check').addEventListener('click',async()=>{
 $('check').disabled=true;$('status').textContent='Checking read-only wallet capability…';
 try{
  const c=await inspectBatchCapability(window.ethereum);
  const owner='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1';
  const read=async(url,method,params)=>{
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
   try{const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:controller.signal});
    if(!r.ok)throw Error('RPC unavailable: '+new URL(url).hostname);
    const j=await r.json();if(j.error||j.result==null)throw Error('RPC read failed');return j.result;
   }finally{clearTimeout(timer);}
  };
  const observations=await Promise.all(['https://mainnet.base.org','https://base-rpc.publicnode.com'].map(async url=>{
   const chain=await read(url,'eth_chainId',[]);
   const latest=await read(url,'eth_getTransactionCount',[owner,'latest']);
   const pending=await read(url,'eth_getTransactionCount',[owner,'pending']);
   if(BigInt(chain)!==8453n||BigInt(latest)!==BigInt(pending))throw Error('Chain or pending nonce disagreement');
   return BigInt(latest);
  }));
  if(observations[0]!==observations[1]||observations[0]!==18393n)throw Error('Nonce changed; reconcile again.');
  $('status').textContent='Atomic support: '+c.status+'\nDual RPC nonce: 18393\n'+c.reason+'\nReview only. No transaction or upgrade requested.';
 }catch(e){$('status').textContent='BLOCKED: '+e.message;}
 finally{$('check').disabled=false;}
});
