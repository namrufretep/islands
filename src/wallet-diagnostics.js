import {withTimeout} from './wallet-connection.js';
import {OWNER_RELEASE_PIN as pin} from './flexible-owner-release.js';
import {encodeFunctionData,decodeFunctionResult,parseAbi} from 'viem';
const abi=parseAbi(['function keyMintEnabled() view returns (bool)','function randomMintEnabled() view returns (bool)']);
const address=a=>typeof a==='string'&&/^0x[0-9a-f]{40}$/i.test(a);
const same=(a,b)=>address(a)&&address(b)&&a.toLowerCase()===b.toLowerCase();
const errorCode=e=>Number.isSafeInteger(Number(e?.code))?String(Number(e.code)):e?.message?.includes('timed out')?'timeout':'unavailable';
// Explicitly limited to read-only RPC methods. Never connects, signs, switches chain, upgrades or sends.
export async function inspectWallet({provider,account,source,timeout=4000}){
 if(!provider?.request||!address(account))throw Error('Connect a wallet before checking.');
 const allowed=new Set(['eth_chainId','eth_accounts','wallet_getCapabilities','eth_call']);
 const read=(method,params)=>{if(!allowed.has(method))throw Error('Non-read RPC forbidden');return withTimeout(Promise.resolve().then(()=>provider.request({method,...(params?{params}:{})})),timeout,method+' timed out');};
 const attempt=async fn=>{try{return {ok:true,value:await fn()};}catch(e){return {ok:false,code:errorCode(e)};}};
 const [chain,accounts,capabilities]=await Promise.all([
  attempt(async()=>{const v=await read('eth_chainId');if(typeof v!=='string'||!/^0x[0-9a-f]+$/i.test(v))throw Error('Invalid chain');return BigInt(v).toString();}),
  attempt(async()=>{const a=await read('eth_accounts');return Array.isArray(a)&&same(a[0],account);}),
  attempt(async()=>{const c=await read('wallet_getCapabilities',[account,['0x2105']]);const status=c?.['0x2105']?.atomic?.status;return ['supported','ready','unsupported'].includes(status)?status:'not-reported';})
 ]);
 let mint=null;
 if(chain.ok&&chain.value==='8453'&&accounts.ok&&accounts.value){
  mint=await Promise.all(['keyMintEnabled','randomMintEnabled'].map(functionName=>attempt(async()=>{
   const data=encodeFunctionData({abi,functionName});
   const result=await read('eth_call',[{to:pin.collection,data},'latest']);
   if(result!=='0x'+'0'.repeat(64)&&result!=='0x'+'0'.repeat(63)+'1')throw Error('Unexpected read result');
   return decodeFunctionResult({abi,functionName,data:result});
  })));
 }
 return {source:source==='farcaster'?'Farcaster':'Browser',chain,accounts,capabilities,mint};
}
export function walletDiagnosticText(r){
 const describe=(v,format)=>v.ok?format(v.value):'Unavailable ('+v.code+')';
 return [
  'Wallet provider: '+r.source,
  'Connected account: '+describe(r.accounts,v=>v?'Matches':'Mismatch'),
  'Network: '+describe(r.chain,v=>v==='8453'?'Base (8453)':'Other chain ('+v+')'),
  'Atomic calls on Base: '+describe(r.capabilities,v=>({supported:'Supported · eligible for combined confirmations',ready:'Wallet upgrade required · not requested',unsupported:'Not supported','not-reported':'Not reported'})[v]),
  ...(r.mint?['Paid mint: '+describe(r.mint[0],v=>v?'OPEN':'CLOSED'),'Random mint: '+describe(r.mint[1],v=>v?'OPEN':'CLOSED')]:['Mint status: not checked on this wallet/network']),
  'Read-only result. Signing and real mint execution not tested.'
 ].join('\n');
}
