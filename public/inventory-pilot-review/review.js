import {exactPilotCalls,verifyPilotCalls} from './pilot.js';
import {freshPilotCheck,requestPilot,readPilotStatus,LOCK} from './live-pilot.js?v=2';
const $=id=>document.getElementById(id);
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
const calls=exactPilotCalls(),names=['Register edition','Set Subantarctic region','Enable shared random eligibility','Set direct offer at 750,000 KEY'];
let ready=false,busy=false,revision=0;
const update=()=>{$('check').disabled=busy;$('confirmPilot').disabled=busy||!ready;$('submitPilot').disabled=busy||!ready||!$('confirmPilot').checked||Boolean(localStorage.getItem(LOCK));};
const invalidate=()=>{ready=false;$('confirmPilot').checked=false;update();};
const provider={request:x=>{if(!window.ethereum?.request)throw Error('Open in MetaMask');if(x.method==='wallet_sendCalls')return window.ethereum.request(x);let timer;return Promise.race([Promise.resolve().then(()=>window.ethereum.request(x)),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Wallet read timed out')),15000);})]).finally(()=>clearTimeout(timer));}};
const rpcs=['https://mainnet.base.org','https://base-rpc.publicnode.com'].map(url=>async ({method,params=[]})=>{
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
 try{const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:controller.signal});
 if(!r.ok)throw Error('RPC unavailable: '+new URL(url).hostname+' '+method);const j=await r.json();if(j.error||j.result==null)throw Error('RPC read failed: '+method);return j.result;}
 finally{clearTimeout(timer);}
});
(async()=>{try{await verifyPilotCalls(calls,sha);$('digestStatus').textContent='PASS · exact eight reviewed calls · zero ETH value';for(let i=0;i<calls.length;i++){const li=document.createElement('li');li.textContent='Token '+(Math.floor(i/4)+1)+' · '+names[i%4]+' · '+calls[i].data.slice(0,10);$('calls').append(li);}$('details').textContent=JSON.stringify(calls,null,2);update();}catch(e){$('digestStatus').textContent='BLOCKED: '+e.message;}})();
$('check').addEventListener('click',async()=>{if(busy)return;busy=true;invalidate();const rev=revision;try{await freshPilotCheck({provider,rpcs,sha,progress:s=>$('status').textContent=s});if(rev!==revision)throw Error('Wallet changed');$('status').textContent='PASS · existing atomic support · nonce 18393 · closed and unregistered on both RPCs. Actual fee will be shown by MetaMask.';ready=true;}catch(e){$('status').textContent='BLOCKED: '+e.message;}finally{busy=false;update();}});
$('confirmPilot').addEventListener('change',update);
$('submitPilot').addEventListener('click',async()=>{if(busy||!ready||!$('confirmPilot').checked)return;busy=true;update();try{const id=await requestPilot({provider,rpcs,sha,storage:localStorage,confirmed:true,progress:s=>$('sendStatus').textContent=s});$('sendStatus').textContent='Batch requested (not verified): '+id+'\nCheck batch status. Do not repeat.';}catch(e){$('sendStatus').textContent='STOP: '+e.message;}finally{busy=false;invalidate();}});
$('checkBatch').addEventListener('click',async()=>{if(busy)return;busy=true;update();try{const r=await readPilotStatus(provider,localStorage);$('sendStatus').textContent=JSON.stringify(r,null,2)+'\nCopy actual transaction hashes for independent verification. Never retry an uncertain batch.';}catch(e){$('sendStatus').textContent='STOP: '+e.message;}finally{busy=false;update();}});
for(const event of ['accountsChanged','chainChanged'])window.ethereum?.on?.(event,()=>{revision++;invalidate();$('status').textContent='Wallet changed; recheck.';});
