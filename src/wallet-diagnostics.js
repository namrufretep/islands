import {withTimeout} from './wallet-connection.js';
import {OWNER_RELEASE_PIN as pin} from './flexible-owner-release.js';
import {createPublicClient,http,keccak256,parseAbi} from 'viem';
import {base} from 'viem/chains';
import {readBaseAtomicCapability} from './wallet-capabilities.js';
const abi=parseAbi(['function keyMintEnabled() view returns (bool)','function randomMintEnabled() view returns (bool)']);
const address=a=>typeof a==='string'&&/^0x[0-9a-f]{40}$/i.test(a);
const same=(a,b)=>address(a)&&address(b)&&a.toLowerCase()===b.toLowerCase();
const hash=v=>typeof v==='string'&&/^0x[0-9a-f]{64}$/i.test(v);
const errorCode=e=>Number.isSafeInteger(Number(e?.code))?String(Number(e.code)):e?.message?.includes('timed out')?'timeout':'unavailable';
const attempt=async fn=>{try{return {ok:true,value:await fn()};}catch(e){return {ok:false,code:errorCode(e)};}};
const publicClients=()=>['https://mainnet.base.org','https://base.publicnode.com'].map(url=>createPublicClient({chain:base,transport:http(url,{timeout:8000,retryCount:0})}));
export async function readMintSwitches(clients=publicClients(),deployment=pin){
 if(clients.length!==2||clients[0]===clients[1])throw Error('Two Base RPCs required');
 const heads=await Promise.all(clients.map(async c=>{if(await c.getChainId()!==8453)throw Error('Wrong chain');return c.getBlock({blockTag:'latest'});}));
 if(heads.some(h=>typeof h.number!=='bigint'||!hash(h.hash)))throw Error('Invalid head');
 const height=heads[0].number<heads[1].number?heads[0].number:heads[1].number;
 const snapshots=await Promise.all(clients.map(async c=>{
  const b=await c.getBlock({blockNumber:height});
  if(b.number!==height||!hash(b.hash))throw Error('Invalid block');
  const code=await c.getBytecode({address:deployment.collection,blockNumber:height});
  if(!code||keccak256(code)!==deployment.collectionCodeHash)throw Error('Collection runtime mismatch');
  const states=await Promise.all(['keyMintEnabled','randomMintEnabled'].map(functionName=>c.readContract({address:deployment.collection,abi,functionName,blockNumber:height})));
  if(states.some(v=>typeof v!=='boolean')||(await c.getBlock({blockNumber:height})).hash!==b.hash)throw Error('Invalid or changed snapshot');
  return {hash:b.hash,states};
 }));
 if(snapshots[0].hash!==snapshots[1].hash||snapshots[0].states.some((v,i)=>v!==snapshots[1].states[i]))throw Error('RPC disagreement');
 return {block:String(height),states:snapshots[0].states};
}
// The wallet receives only account, chain and capability reads.
// Contract reads use public Base RPCs, independent of wallet read support.
export async function inspectWallet({provider,account,source,timeout=4000,clients}){
 if(!provider?.request||!address(account))throw Error('Connect a wallet before checking.');
 const read=method=>{if(!['eth_chainId','eth_accounts'].includes(method))throw Error('Non-read RPC forbidden');return withTimeout(Promise.resolve().then(()=>provider.request({method})),timeout,method+' timed out');};
 const [chain,accounts,capabilities,mint]=await Promise.all([
  attempt(async()=>{const v=await read('eth_chainId');if(typeof v!=='string'||!/^0x[0-9a-f]+$/i.test(v))throw Error('Invalid chain');return BigInt(v).toString();}),
  attempt(async()=>{const a=await read('eth_accounts');return Array.isArray(a)&&same(a[0],account);}),
  attempt(()=>readBaseAtomicCapability(provider,account,timeout)),
  attempt(()=>readMintSwitches(clients))
 ]);
 return {source:source==='farcaster'?'Farcaster':'Browser',chain,accounts,capabilities,mint};
}
export function walletDiagnosticText(r){
 const describe=(v,format)=>v.ok?format(v.value):'Unavailable ('+v.code+')';
 return [
  'Wallet provider: '+r.source,
  'Connected account: '+describe(r.accounts,v=>v?'Matches':'Mismatch'),
  'Network: '+describe(r.chain,v=>v==='8453'?'Base (8453)':'Other chain ('+v+')'),
  'Atomic calls on Base: '+describe(r.capabilities,v=>({supported:'Supported · eligible for combined confirmations',ready:'Wallet upgrade required · not requested',unsupported:'Not supported','not-reported':'Not reported · use individual confirmations'})[v]),
  ...(r.mint.ok?['Base public RPCs · block '+r.mint.value.block,'Paid mint: '+(r.mint.value.states[0]?'OPEN':'CLOSED'),'Random mint: '+(r.mint.value.states[1]?'OPEN':'CLOSED')]:['Mint status: unavailable from public Base RPCs']),
  'Read-only result. Signing and real mint execution not tested.'
 ].join('\n');
}
