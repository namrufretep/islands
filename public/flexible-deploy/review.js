const $=id=>document.getElementById(id);
const owner='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1';
const key='0xb0ca1e094a1779018b194ac6151ece8d6f05db07';
const digest='90d7e7be5a0a1e71ecf2c834c47c6a7f1ed6f96dafa285aa5aa4284c26646391';
const keyDigest='de24eafdaa96bf9450651033c1382046da9d0b9c22df304cc01a0ff495b804fb';
const runtimeDigest='de6dd487ee7bfe84578e8b3a387f67becde622b32dfefaead169db593053fd82';
const urls=['https://mainnet.base.org','https://base.publicnode.com'];
const allow=new Set(['eth_chainId','eth_getBlockByNumber','eth_getCode','eth_getBalance','eth_getTransactionCount','eth_call','eth_estimateGas','eth_gasPrice','eth_getTransactionByHash','eth_getTransactionReceipt']);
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
let generation=0,creation=null,reviewed=null;
const lockKey='islands:closed-deployment:8453:'+digest;
let busy=false;
const pending=()=>localStorage.getItem(lockKey);
const updateDeploy=()=>{$('deploy').disabled=busy||!creation||!reviewed||!$('consent').checked||Boolean(pending());};
$('consent').onchange=updateDeploy;
$('creation').onchange=async()=>{
 const ticket=++generation;creation=null;reviewed=null;updateDeploy();$('review').disabled=true;
 try{
  const f=$('creation').files[0];if(!f||f.size>70000)throw Error('Choose unsigned-creation.hex from the linked package');
  const data=(await f.text()).trim();
  if(data.length!==66730||await sha(data)!==digest)throw Error('Candidate digest does not match the reviewed build');
  if(ticket!==generation)return;
  creation=data;$('review').disabled=false;$('result').textContent='Exact creation bytecode verified. Ready for read-only Base simulation.';
 }catch(e){if(ticket===generation)$('result').textContent=e.message;}
};
async function preflight(){
 if(!creation)throw Error('Choose and verify candidate');
 const ticket=generation,data=creation;$('result').textContent='Checking both independent Base RPCs…';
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
  if(ticket!==generation)throw Error('Candidate changed');
  if(rows[0].balance<=cost)throw Error('Insufficient balance for execution fees');
  $('result').textContent='Verified finalized block: '+BigInt(block)+'\nWallet balance: '+eth(rows[0].balance)+'\nExecution gas estimates: '+rows.map(r=>String(r.gas)).join(' / ')+'\nConservative execution-fee estimate: '+eth(cost)+'\n'+(rows[0].balance<=cost?'Insufficient balance for this estimate.':'L1 data fees and wallet fee settings still additional.')+'\nRead-only. No deployment approval or transaction.';
  return {tx,cost,at:Date.now(),generation:ticket};
 }catch(e){throw e;}
}
$('review').onclick=async()=>{
 if(!creation||busy)return;
 reviewed=null;updateDeploy();$('review').disabled=true;
 try{reviewed=await preflight();}catch(e){$('result').textContent='Check failed: '+e.message;}
 finally{$('review').disabled=!creation;updateDeploy();}
};
// Read-only wallet checks never send or sign transactions. A timed-out consent
// prompt may still exist in MetaMask; do not open a second prompt until it settles.
let connectRequest=null;
function walletRead(provider,method,timeout=8000){
 let timer;
 return Promise.race([Promise.resolve().then(()=>provider.request({method})),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(method+' did not respond. Check MetaMask for an open request, then return and retry the read-only check.')),timeout);})]).finally(()=>clearTimeout(timer));
}
function ensurePageOrigin(){
 if(window.location.origin!=='https://islands-kappa.vercel.app')throw Error('Open the official ISLANDS domain directly. Do not connect on another origin.');
}
$('wallet').onclick=async()=>{
 if($('wallet').disabled)return;
 $('wallet').disabled=true;
 $('walletStatus').textContent='Checking existing wallet connection…';
 try{
  ensurePageOrigin();
  const provider=window.ethereum;
  if(!provider?.request)throw Error('No wallet provider found. Open this page in the MetaMask browser.');
  let accounts=await walletRead(provider,'eth_accounts');
  if(!accounts?.length){
   if(!connectRequest){
    $('walletStatus').textContent='Please approve only the connection prompt in MetaMask. No signature or transaction.';
    const request=Promise.resolve().then(()=>provider.request({method:'eth_requestAccounts'}));
    connectRequest=request;
    request.then(()=>{if(connectRequest===request)connectRequest=null;},()=>{if(connectRequest===request)connectRequest=null;});
   }else $('walletStatus').textContent='An earlier connection request is still open. Check MetaMask.';
   let timer;
   try{accounts=await Promise.race([connectRequest,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Connection request still pending. Check MetaMask for its prompt. You can retry the read-only check, but no second connection prompt will be opened.')),15000);})]);}finally{clearTimeout(timer);}
  }
  if(accounts?.[0]?.toLowerCase()!==owner)throw Error('Select the administrator wallet.');
  const chain=await walletRead(provider,'eth_chainId');
  if(BigInt(chain)!==8453n)throw Error('Select Base in your wallet and check again.');
  $('walletStatus').textContent='Administrator wallet on Base verified. No signing or transaction requested.';
 }catch(e){$('walletStatus').textContent=e?.code===4001?'Connection rejected. No transaction sent.':e?.code===-32002?'MetaMask already has a pending connection request. Open the wallet and resolve it before retrying.':String(e?.message||e);}finally{$('wallet').disabled=false;$('wallet').textContent='Check wallet connection again';}
};

function showHash(hash){
 if(!/^0x[0-9a-f]{64}$/i.test(hash))throw Error('Invalid transaction hash');
 $('txLink').href='https://basescan.org/tx/'+hash;$('txLink').hidden=false;
 $('verifyReceipt').disabled=false;
}
async function assertWallet(provider){
 ensurePageOrigin();
 const [accounts,chain]=await Promise.all([walletRead(provider,'eth_accounts'),walletRead(provider,'eth_chainId')]);
 if(accounts?.[0]?.toLowerCase()!==owner||BigInt(chain)!==8453n)throw Error('Select the administrator wallet on Base');
}
$('deploy').onclick=async()=>{
 if(busy||!reviewed||!creation||!$('consent').checked)return;
 busy=true;updateDeploy();$('creation').disabled=$('review').disabled=true;
 try{
  if(!navigator.locks?.request)throw Error('Wallet browser does not support safe deployment locking. Use a supported browser; do not bypass.');
  await navigator.locks.request(lockKey,{ifAvailable:true},async lock=>{
   if(!lock||pending())throw Error('Previous deployment unresolved. Never retry before checking the transaction.');
   const provider=window.ethereum;if(!provider?.request)throw Error('Open in MetaMask browser');
   await assertWallet(provider);
   const p=await preflight();
   if(!$('consent').checked||p.generation!==generation||Date.now()-p.at>30000)throw Error('Consent or preflight expired');
   await assertWallet(provider);
   if(pending())throw Error('Previous deployment unresolved');
   localStorage.setItem(lockKey,JSON.stringify({state:'awaiting-wallet',nonce:18394,at:Date.now()}));
   let hash;
   try{hash=await provider.request({method:'eth_sendTransaction',params:[{...p.tx,nonce:hex(18394n)}]});}
   catch(e){if(e?.code===4001){localStorage.removeItem(lockKey);throw Error('You rejected the deployment in the wallet.');}throw Error('Wallet result uncertain. Check your wallet history; do not retry.');}
   if(!/^0x[0-9a-f]{64}$/i.test(hash))throw Error('Wallet result uncertain. Do not retry.');
   localStorage.setItem(lockKey,JSON.stringify({state:'submitted',nonce:18394,hash,at:Date.now()}));
   showHash(hash);$('deployStatus').textContent='Transaction submitted. Verify the finalized receipt before proceeding. No mint activation.';
  });
 }catch(e){$('deployStatus').textContent=e.message;}finally{busy=false;reviewed=null;$('creation').disabled=false;$('review').disabled=!creation;updateDeploy();}
};
$('verifyReceipt').onclick=async()=>{
 $('verifyReceipt').disabled=true;
 try{
  const saved=JSON.parse(pending()||'null'),hash=saved?.hash;
  if(!/^0x[0-9a-f]{64}$/i.test(hash||''))throw Error('No recorded transaction hash');
  const results=await Promise.all(urls.map(async u=>{
   if(BigInt(await rpc(u,'eth_chainId'))!==8453n)throw Error('Wrong chain');
   const [tx,receipt,tip]=await Promise.all([rpc(u,'eth_getTransactionByHash',[hash]),rpc(u,'eth_getTransactionReceipt',[hash]),rpc(u,'eth_getBlockByNumber',['finalized',false])]);
   if(!tx||!receipt||!tip||BigInt(tip.number)<BigInt(receipt.blockNumber))throw Error('Receipt is not finalized yet');
   if(tx.hash.toLowerCase()!==hash.toLowerCase()||receipt.transactionHash.toLowerCase()!==hash.toLowerCase()||tx.from.toLowerCase()!==owner||tx.to!==null||BigInt(tx.nonce)!==18394n||BigInt(tx.value)!==0n||await sha(tx.input)!==digest||BigInt(receipt.status)!==1n||!/^0x[0-9a-f]{40}$/i.test(receipt.contractAddress||''))throw Error('Unexpected transaction or receipt');
   const block=await rpc(u,'eth_getBlockByNumber',[receipt.blockNumber,false]);
   if(block.hash!==receipt.blockHash)throw Error('Receipt block changed');
   const code=await rpc(u,'eth_getCode',[receipt.contractAddress,receipt.blockNumber]);
   if(await sha(code)!==runtimeDigest)throw Error('Deployed runtime differs');
   const actualOwner=await rpc(u,'eth_call',[{to:receipt.contractAddress,data:'0x8da5cb5b'},receipt.blockNumber]);
   if(actualOwner.slice(-40).toLowerCase()!==owner.slice(2))throw Error('Owner mismatch');
   return {collection:receipt.contractAddress.toLowerCase(),block:receipt.blockNumber,blockHash:receipt.blockHash};
  }));
  if(JSON.stringify(results[0])!==JSON.stringify(results[1]))throw Error('Independent receipt disagreement');
  localStorage.setItem(lockKey,JSON.stringify({...saved,state:'verified',...results[0]}));
  $('receiptStatus').textContent='Verified closed deployment: '+results[0].collection+' · Base block '+BigInt(results[0].block)+'. Registration and activation remain separate.';
 }catch(e){$('receiptStatus').textContent=e.message;}finally{$('verifyReceipt').disabled=false;}
};
try{const saved=JSON.parse(pending()||'null');if(saved?.hash){showHash(saved.hash);$('deployStatus').textContent='Existing deployment transaction recorded; verify receipt, do not repeat.';}else if(saved)$('deployStatus').textContent='Previous submission unresolved. Check wallet history; do not retry.';}catch{$('deployStatus').textContent='Cannot read persistent deployment lock.';}
updateDeploy();
