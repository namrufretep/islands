import {reviewedTransaction,verifyDirect,requestDirect,LOCK} from './direct.js';
const $=id=>document.getElementById(id);
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
let group,busy=false,ready=false,revision=0;
const update=()=>{$('check').disabled=busy||!group;$('consent').disabled=busy||!ready;$('send').disabled=busy||!ready||!$('consent').checked||Boolean(localStorage.getItem(LOCK));};
const invalidate=()=>{ready=false;$('consent').checked=false;update();};
const provider={request:x=>{if(!window.ethereum?.request)throw Error('Open in MetaMask');if(x.method==='eth_sendTransaction')return window.ethereum.request(x);let t;return Promise.race([Promise.resolve().then(()=>window.ethereum.request(x)),new Promise((_,reject)=>{t=setTimeout(()=>reject(Error('Wallet read timeout')),15000);})]).finally(()=>clearTimeout(t));}};
const rpcs=['https://mainnet.base.org','https://base-rpc.publicnode.com'].map(url=>async ({method,params=[]})=>{
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),15000);
 try{const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:ctrl.signal});if(!r.ok)throw Error('RPC HTTP '+r.status);const j=await r.json();if(j.error||j.result==null)throw Error('RPC read failed');return j.result;}finally{clearTimeout(timer);}
});
(async()=>{try{const r=await fetch('../inventory-group-review/group.json',{cache:'no-store'});if(!r.ok)throw Error('Missing reviewed calls');const g=await r.json(),{tx,request}=await reviewedTransaction(g,sha);group=g;$('details').textContent=JSON.stringify({transaction:tx,innerCalls:request.params[0].calls},null,2);$('digest').textContent='PASS · exact 32 reviewed calls in self-execution';update();}catch(e){$('digest').textContent='BLOCKED: '+e.message;}})();
const progress=s=>$('status').textContent=s;
$('check').onclick=async()=>{if(busy)return;busy=true;invalidate();const rev=revision;try{const {results}=await verifyDirect({provider,rpcs,group,sha,progress});if(rev!==revision)throw Error('Wallet changed');ready=true;$('status').textContent='PASS · existing delegation unchanged · both RPC simulations succeeded · estimated gas '+results[0].gas;}catch(e){$('status').textContent='BLOCKED: '+e.message;}finally{busy=false;update();}};
$('consent').onchange=update;
$('send').onclick=async()=>{if(busy||!ready||!$('consent').checked)return;busy=true;update();const rev=revision;try{const hash=await requestDirect({provider,rpcs,group,sha,progress,storage:localStorage,confirmed:true,unchanged:()=>revision===rev});$('result').textContent='Transaction hash: '+hash+'\nIndependent verification required. Do not retry.';}catch(e){$('result').textContent='STOP: '+e.message;}finally{busy=false;invalidate();}};
for(const event of ['accountsChanged','chainChanged'])window.ethereum?.on?.(event,()=>{revision++;invalidate();});
