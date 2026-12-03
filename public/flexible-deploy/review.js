const $=id=>document.getElementById(id);
const owner='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1';
const key='0xb0ca1e094a1779018b194ac6151ece8d6f05db07';
const digest='90d7e7be5a0a1e71ecf2c834c47c6a7f1ed6f96dafa285aa5aa4284c26646391';
const keyDigest='de24eafdaa96bf9450651033c1382046da9d0b9c22df304cc01a0ff495b804fb';
const runtimeDigest='de6dd487ee7bfe84578e8b3a387f67becde622b32dfefaead169db593053fd82';
const urls=['https://mainnet.base.org','https://base.publicnode.com'];
const allow=new Set(['eth_chainId','eth_getBlockByNumber','eth_getCode','eth_getBalance','eth_getTransactionCount','eth_call','eth_estimateGas','eth_gasPrice']);
const hex=n=>'0x'+n.toString(16);
const eth=n=>{const s=n.toString().padStart(19,'0');return s.slice(0,-18)+'.'+s.slice(-18).replace(/0+$/,'').padEnd(1,'0')+' ETH';};
async function sha(h){
 if(!/^0x(?:[a-f0-9]{2})+$/i.test(h))throw Error('Invalid bytecode');
 const b=Uint8Array.from(h.slice(2).match(/../g),v=>parseInt(v,16));
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
}
async function rpc(url,method,params=[]){
 if(!allow.has(method))throw Error('Only read-only RPC methods permitted');
 const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(25000)});
 if(!r.ok)throw Error('Base RPC unavailable');
 const j=await r.json();if(j.error||!Object.hasOwn(j,'result'))throw Error(j.error?.message||'Missing RPC result');return j.result;
}
let generation=0,creation=null;
$('creation').onchange=async()=>{
 const ticket=++generation;creation=null;$('review').disabled=true;
 try{
  const f=$('creation').files[0];if(!f||f.size>70000)throw Error('Choose unsigned-creation.hex from the linked package');
  const data=(await f.text()).trim();
  if(data.length!==66730||await sha(data)!==digest)throw Error('Candidate digest does not match the reviewed build');
  if(ticket!==generation)return;
  creation=data;$('review').disabled=false;$('result').textContent='Exact creation bytecode verified. Ready for read-only Base simulation.';
 }catch(e){if(ticket===generation)$('result').textContent=e.message;}
};
$('review').onclick=async()=>{
 if(!creation)return;
 const ticket=generation,data=creation;$('review').disabled=true;$('result').textContent='Checking both independent Base RPCs…';
 try{
  const heads=await Promise.all(urls.map(async u=>{
   if(BigInt(await rpc(u,'eth_chainId'))!==8453n)throw Error('Wrong network');
   return BigInt((await rpc(u,'eth_getBlockByNumber',['finalized',false])).number);
  }));
  const block=hex(heads.reduce((a,b)=>a<b?a:b)),tx={from:owner,data,value:'0x0'};
  const rows=await Promise.all(urls.map(async u=>{
   const [header,code,balance,nonce,pending,runtime,gas,gasPrice]=await Promise.all([
    rpc(u,'eth_getBlockByNumber',[block,false]),rpc(u,'eth_getCode',[key,block]),rpc(u,'eth_getBalance',[owner,block]),rpc(u,'eth_getTransactionCount',[owner,block]),rpc(u,'eth_getTransactionCount',[owner,'pending']),rpc(u,'eth_call',[tx,block]),rpc(u,'eth_estimateGas',[tx]),rpc(u,'eth_gasPrice')
   ]);
   if(!header?.hash||await sha(code)!==keyDigest||await sha(runtime)!==runtimeDigest||BigInt(nonce)!==18394n||BigInt(pending)!==18394n)throw Error('Candidate, token, or wallet nonce changed; obtain a fresh pinned review. Do not retry deployment.');
   return {hash:header.hash,balance:BigInt(balance),gas:BigInt(gas),gasPrice:BigInt(gasPrice)};
  }));
  if(rows[0].hash!==rows[1].hash||rows[0].balance!==rows[1].balance)throw Error('Independent providers disagree');
  const costs=rows.map(r=>r.gas*r.gasPrice),cost=costs.reduce((a,b)=>a>b?a:b);
  if(ticket!==generation)return;
  $('result').textContent='Verified finalized block: '+BigInt(block)+'\nWallet balance: '+eth(rows[0].balance)+'\nExecution gas estimates: '+rows.map(r=>String(r.gas)).join(' / ')+'\nConservative execution-fee estimate: '+eth(cost)+'\n'+(rows[0].balance<=cost?'Insufficient balance for this estimate.':'L1 data fees and wallet fee settings still additional.')+'\nRead-only. No deployment approval or transaction.';
 }catch(e){if(ticket===generation)$('result').textContent='Check failed: '+e.message;}finally{if(ticket===generation)$('review').disabled=!creation;}
};
$('wallet').onclick=async()=>{
 const provider=window.ethereum;$('wallet').disabled=true;
 try{
  if(!provider?.request)throw Error('Open this page in the MetaMask browser');
  const accounts=await provider.request({method:'eth_requestAccounts'});
  const chain=await provider.request({method:'eth_chainId'});
  if(accounts?.[0]?.toLowerCase()!==owner)throw Error('Select the administrator wallet');
  if(BigInt(chain)!==8453n)throw Error('Select Base in your wallet and check again');
  $('walletStatus').textContent='Administrator wallet on Base verified. No signing or transaction requested.';
 }catch(e){$('walletStatus').textContent=e.message;}finally{$('wallet').disabled=false;}
};
