// Read-only UI permission. Published artwork files are not private storage.
export const administratorWallet='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1';
const same=(a,b)=>typeof a==='string'&&a.toLowerCase()===b.toLowerCase();
export function createAdminPreview({verify,verifyTyped,origin,scope='gallery',onChange=()=>{},onProgress=()=>{},now=Date.now,nonce=()=>crypto.randomUUID(),schedule=setTimeout,cancel=clearTimeout}){
 if(!['gallery','mint-controls'].includes(scope))throw Error('Invalid administrator scope');
 const mint=scope==='mint-controls';
 let provider=null,account=null,active=false,busy=false,expires=0,revision=0,timer=null;
 const state=()=>({eligible:same(account,administratorWallet),active:active&&now()<expires,busy});
 const notify=()=>onChange(state());
 function revoke(){revision++;active=false;busy=false;expires=0;if(timer)cancel(timer);timer=null;notify()}
 const accountsChanged=accounts=>{const next=accounts?.[0]||null;if(same(account,next))return;account=next;revoke()};
 const disconnected=()=>{account=null;revoke()};
 // Preview signature is origin/address-bound, read-only and chain independent.
 const chainChanged=()=>{if(mint)revoke();};
 function bind(next,accounts=[]){
  if(provider===next&&same(account,accounts[0]))return;
  if(provider){provider.removeListener?.('accountsChanged',accountsChanged);provider.removeListener?.('disconnect',disconnected);provider.removeListener?.('chainChanged',chainChanged)}
  provider=next;account=accounts[0]||null;revoke();
  provider?.on?.('accountsChanged',accountsChanged);provider?.on?.('disconnect',disconnected);provider?.on?.('chainChanged',chainChanged);
 }
 async function enter({typed=false}={}){
  if(!provider||!state().eligible||busy)throw Error('Connect the administrator wallet first.');
  if(typed&&typeof verifyTyped!=='function')throw Error('Typed signature verification unavailable.');
  revoke();busy=true;notify();const token=revision,p=provider;
  try{
   onProgress('Reading wallet account…');
   const accounts=await p.request({method:'eth_accounts'});
   if(token!==revision||!same(accounts?.[0],administratorWallet))throw Error('Wallet changed. Please reconnect.');
   const issued=now(),expiry=issued+30*60*1000;
   const message=`${new URL(origin).host} requests ${mint?'an ISLANDS mint-controls session':'a read-only ISLANDS administrator preview'}.\n\nWallet: ${administratorWallet}\nURI: ${origin}\nPurpose: ${mint?'Authorize the mint-controls interface for this session only. Each change requires a separate owner transaction.':'View unreleased artwork.'} No transaction, token approval or transfer.\nNonce: ${nonce()}\nIssued At: ${new Date(issued).toISOString()}\nExpiration Time: ${new Date(expiry).toISOString()}`;
   const hex='0x'+Array.from(new TextEncoder().encode(message),b=>b.toString(16).padStart(2,'0')).join('');
   let signature,verified;
   if(typed){
    const data={domain:{name:mint?'ISLANDS Mint Controls':'ISLANDS Administrator Preview',version:'1',chainId:8453},primaryType:'AdministratorPreview',types:{AdministratorPreview:[{name:'wallet',type:'address'},{name:'origin',type:'string'},{name:'statement',type:'string'}]},message:{wallet:administratorWallet,origin,statement:message}};
    const signingData={...data,types:{EIP712Domain:[{name:'name',type:'string'},{name:'version',type:'string'},{name:'chainId',type:'uint256'}],...data.types}};
    onProgress('Waiting for eth_signTypedData_v4 wallet signature…');
    try{signature=await p.request({method:'eth_signTypedData_v4',params:[accounts[0],JSON.stringify(signingData)]});}catch(e){throw Error('Base typed signature request failed: '+(e.message||'unknown error')+(e.code!==undefined?' (RPC '+String(e.code)+')':''),{cause:e});}
    if(token!==revision)throw Error('Administrator verification cancelled.');
    onProgress('Checking typed signature…');
    verified=await verifyTyped({...data,address:administratorWallet,signature});
   }else{
    onProgress('Waiting for personal_sign wallet signature…');
    try{signature=await p.request({method:'personal_sign',params:[hex,accounts[0]]});}catch(e){throw Error('Wallet message signature failed: '+(e.message||e.code||'unknown error'),{cause:e});}
    if(token!==revision)throw Error('Administrator verification cancelled.');
    onProgress('Checking wallet message signature…');
    verified=await verify({address:administratorWallet,message,signature});
   }
   if(!verified)throw Error('Wallet signature could not be verified.');
   const current=await p.request({method:'eth_accounts'});
   if(token!==revision||!same(current?.[0],administratorWallet)||now()>=expiry)throw Error('Wallet changed or verification expired.');
   active=true;expires=expiry;timer=schedule(revoke,Math.max(0,expiry-now()));
  }finally{if(token===revision){busy=false;notify()}}
 }
 return {bind,enter,exit:revoke,state};
}
