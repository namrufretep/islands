import {buildGroupRequest,checkGroup,LOCK} from './group-core.js';
import {submitReviewedGroup} from './wallet-response.js';
import {inspectPilotBatchStatus} from '../inventory-pilot-review/batch-review.js';
const $=id=>document.getElementById(id);
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
let request,busy=false,ready=false,revision=0;
const update=()=>{$('check').disabled=busy||!request;$('consent').disabled=busy||!ready;$('send').disabled=busy||!ready||!$('consent').checked||Boolean(localStorage.getItem(LOCK));};
const invalidate=()=>{ready=false;$('consent').checked=false;update();};
const provider={request:x=>{if(!window.ethereum?.request)throw Error('Open in MetaMask');if(x.method==='wallet_sendCalls')return window.ethereum.request(x);let t;return Promise.race([Promise.resolve().then(()=>window.ethereum.request(x)),new Promise((_,reject)=>{t=setTimeout(()=>reject(Error('Wallet read timeout')),15000);})]).finally(()=>clearTimeout(t));}};
const rpcs=['https://mainnet.base.org','https://base-rpc.publicnode.com'].map(url=>async ({method,params=[]})=>{
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),15000);
 try{const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:ctrl.signal});if(!r.ok)throw Error('RPC HTTP '+r.status);const j=await r.json();if(j.error||j.result==null)throw Error('RPC read failed');return j.result;}finally{clearTimeout(timer);}
});
(async()=>{try{const r=await fetch('./group.json',{cache:'no-store'});if(!r.ok)throw Error('Missing reviewed calls');request=await buildGroupRequest(await r.json(),sha);$('digest').textContent='PASS · exact 32 reviewed calls · zero ETH value';$('details').textContent=JSON.stringify(request.params[0].calls,null,2);update();}catch(e){$('digest').textContent='BLOCKED: '+e.message;}})();
const preflight=async()=>{const rev=revision;await checkGroup({provider,rpcs,request,sha,progress:s=>$('status').textContent=s});if(rev!==revision)throw Error('Wallet changed');};
$('check').onclick=async()=>{if(busy)return;busy=true;invalidate();try{await preflight();ready=true;$('status').textContent='PASS · eight unused editions · nonce 18394 · mint closed';}catch(e){$('status').textContent='BLOCKED: '+e.message;}finally{busy=false;update();}};
$('consent').onchange=update;
$('send').onclick=async()=>{if(busy||!ready||!$('consent').checked)return;busy=true;update();try{const id=await submitReviewedGroup({provider,storage:localStorage,lockKey:LOCK,request,confirmed:true,preflight});$('result').textContent='Wallet batch ID: '+id+'\nCheck status. Do not repeat.';}catch(e){$('result').textContent='STOP: '+e.message;}finally{busy=false;invalidate();}};
$('receipt').onclick=async()=>{try{const record=JSON.parse(localStorage.getItem(LOCK)||'null');if(!record?.id)throw Error('No recorded wallet ID; use transaction history. Never retry.');const result=await provider.request({method:'wallet_getCallsStatus',params:[record.id]});$('result').textContent=JSON.stringify({walletStatus:result,interpretation:inspectPilotBatchStatus(result)},null,2)+'\nIndependent receipt review still required.';}catch(e){$('result').textContent='STOP: '+e.message;}};
for(const event of ['accountsChanged','chainChanged'])window.ethereum?.on?.(event,()=>{revision++;invalidate();});
