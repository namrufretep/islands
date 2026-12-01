'use strict';
const OWNER='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1';
const EXPECTED='6b585c041f7812695a738fa28f7d4eae5a1db29e034852b7a99446e3b11a3e68';
const COMMIT='d3f14ca471553aeb29facad807a073b58b3cce29';
const $=id=>document.getElementById(id);
let candidate=null,busy=false;
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const eth=n=>{const s=BigInt(n).toString().padStart(19,'0');return s.slice(0,-18)+'.'+(s.slice(-18).replace(/0+$/,'')||'0')+' ETH';};
async function load(){
 try{
  const a=JSON.parse($('candidateData').textContent);
  if(a.status!=='unsigned_review_only'||a.sourceCommit!==COMMIT||a.chainId!==8453||!same(a.from,OWNER)||a.to!==null||a.value!=='0x0'||!/^0x[0-9a-f]{50292}$/i.test(a.data))throw Error('Candidate identity mismatch');
  const bytes=Uint8Array.from(a.data.slice(2).match(/../g),x=>parseInt(x,16));
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(digest!==EXPECTED)throw Error('Creation code hash mismatch');
  candidate=a;$('artifact').textContent='Checked creation code matches the pinned CI SHA-256. Deployment remains disabled.';
 }catch(e){$('artifact').textContent='Review blocked: '+e.message;}
}
function details(rows){const out=$('details');out.replaceChildren();for(const [k,v] of rows){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=k;dd.textContent=v;out.append(dt,dd);}}
// Only called from a user-initiated connection or checkout review; never while sending a transaction.
async function ensureBase(request,onStatus=()=>{}){
 if(BigInt(await request({method:'eth_chainId'}))===8453n)return;
 onStatus('Switching to Base… Confirm the network change in your wallet if prompted.');
 const params=[{chainId:'0x2105'}];
 try{await request({method:'wallet_switchEthereumChain',params});}
 catch(e){
  const code=e?.code??e?.data?.originalError?.code;
  if(Number(code)!==4902&&Number(e?.data?.originalError?.code)!==4902)throw e;
  await request({method:'wallet_addEthereumChain',params:[{chainId:'0x2105',chainName:'Base',nativeCurrency:{name:'Ether',symbol:'ETH',decimals:18},rpcUrls:['https://mainnet.base.org'],blockExplorerUrls:['https://basescan.org']}]});
  if(BigInt(await request({method:'eth_chainId'}))!==8453n)await request({method:'wallet_switchEthereumChain',params});
 }
 if(BigInt(await request({method:'eth_chainId'}))!==8453n)throw Error('Base network was not selected. Confirm the network change and try again.');
}
async function inspect(connect){
 if(busy)return;
 busy=true;$('connect').disabled=$('recheck').disabled=true;details([]);$('status').textContent='Checking wallet connection…';
 try{
  const provider=window.ethereum?.providers?.find(p=>p.isMetaMask)||window.ethereum;if(!provider?.request)throw Error('Open this page in the MetaMask mobile browser.');
  const request=(args)=>Promise.race([provider.request(args),new Promise((_,reject)=>setTimeout(()=>reject(Error('Wallet request timed out. Check MetaMask for a connection or network prompt, then retry.')),60000))]);
  const accounts=await request({method:connect?'eth_requestAccounts':'eth_accounts'});
  if(!same(accounts?.[0],OWNER))throw Error('Select the administrator wallet '+OWNER+'.');
  await ensureBase(request,message=>{$('status').textContent=message;});
  const selected=await request({method:'eth_accounts'});
  if(!same(selected?.[0],OWNER))throw Error('Wallet changed during network switch. Select the administrator wallet.');
  const balance=BigInt(await request({method:'eth_getBalance',params:[OWNER,'latest']}));
  details([['Wallet',OWNER],['Balance on Base',eth(balance)]]);
  if(!candidate){$('status').textContent='Wallet and Base network confirmed. Gas estimate blocked until creation code is verified.';return;}
  $('status').textContent='Wallet connected. Estimating deployment gas…';
  const gas=BigInt(await request({method:'eth_estimateGas',params:[{from:OWNER,data:candidate.data,value:'0x0'}]}));
  const price=BigInt(await request({method:'eth_gasPrice'}));
  const latest=await request({method:'eth_accounts'});
  if(!same(latest?.[0],OWNER)||BigInt(await request({method:'eth_chainId'}))!==8453n)throw Error('Wallet or network changed.');
  details([['Wallet',OWNER],['Balance on Base',eth(balance)],['Estimated deployment gas',gas.toString()+' units'],['Estimated execution fee',eth(gas*price)]]);
  $('status').textContent=balance>gas*price?'Wallet and network match. Estimated execution fee covered; L1 fees remain additional. No transaction sent.':'Wallet matches, but estimated execution gas is not covered.';
 }catch(e){$('status').textContent=e.message||'Read-only wallet check failed.';}
 finally{busy=false;$('connect').disabled=$('recheck').disabled=false;}
}
$('connect').onclick=()=>void inspect(true);$('recheck').onclick=()=>void inspect(false);
void load();
