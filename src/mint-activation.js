import {parseAbi,encodeFunctionData,decodeEventLog,keccak256,formatUnits} from 'viem';
import {CREATOR_ADDRESS} from './launch-config.js';
import {creatorMintAllowed} from './creator-mint.js';
import {assertRecoveryDeployment,recoveryAbi,recoveryPlan,executeRecoveryAction} from './flexible-recovery.js';
import {readRandomQueueSnapshot,canAllocateBlockedQueue,sameAllocationReview} from './random-queue.js';
import {assertFlexibleWallet,flexiblePendingKey} from './flexible-transactions.js';
import {flexibleAbi} from './flexible-checkout.js';
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const hash=h=>typeof h==='string'&&/^0x[0-9a-f]{64}$/i.test(h);
export const activationAbi=parseAbi(['function setKeyMintEnabled(bool enabled)','function setRandomMintEnabled(bool enabled)','event KeyMintEnabled(bool enabled)','event RandomMintEnabled(bool enabled)']);
export function activationVisible(config,wallet){return !!wallet?.provider&&creatorMintAllowed(config,wallet.address)&&config.checkoutTransactions===true;}
export function activationReadable(config,wallet){return activationVisible(config,wallet)&&['browser','farcaster'].includes(wallet.source);}
// Native direct mode is only permission to prepare a transaction, never proof of wallet ownership.
// The pinned contract checks onlyOwner on each signed transaction; all preflight and receipt checks remain mandatory.
export const NATIVE_OWNER_TRANSACTION='native-owner-transaction';
export function activationAllowed(config,wallet,admin){return activationReadable(config,wallet)&&(admin===true||(wallet.source==='farcaster'&&admin===NATIVE_OWNER_TRANSACTION));}
export function activationPlan(config,wallet,admin,s,kind,enabled){
 if(!activationAllowed(config,wallet,admin))throw Error('Verified administrator and owner wallet on Base required');
 if(!['paid','random'].includes(kind)||typeof enabled!=='boolean'||typeof s?.paid!=='boolean'||typeof s?.random!=='boolean')throw Error('Invalid mint activation');
 if(s[kind]===enabled)throw Error('This switch already has the requested state');
 if(enabled&&(s.available<=0n||!s.paymentEnabled||s.prices.some(p=>typeof p!=='bigint'||p<100n)))throw Error('No verified paid mint inventory or payment configuration');
 if(kind==='random'&&enabled&&(!s.paid||!s.randomReady))throw Error('Open paid mint first and verify randomness configuration');
 const functionName=kind==='paid'?'setKeyMintEnabled':'setRandomMintEnabled';
 return {kind,enabled,to:config.collection,data:encodeFunctionData({abi:activationAbi,functionName,args:[enabled]}),event:kind==='paid'?'KeyMintEnabled':'RandomMintEnabled'};
}
export async function readActivation(client,config,wallet){
 if(!activationReadable(config,wallet))throw Error('Connected owner wallet required for this status view');
 const b=await client.getBlock(),read=await assertRecoveryDeployment(client,config,b.number);
 const cr=(n,a=[])=>read(config.collection,flexibleAbi,n,a);
 const [owner,paid,random,payment,available,pending]=await Promise.all([cr('owner'),cr('keyMintEnabled'),cr('randomMintEnabled'),cr('payments',[(config.mintAsset||config.assets[0]).address]),cr('availableInPool',['0x'+'00'.repeat(32)]),cr('pendingDraws')]);
 if(!same(owner,CREATOR_ADDRESS))throw Error('Collection owner mismatch');
 let fee=null;try{fee=await cr('entropyFee');}catch{}
 if(!same((await client.getBlock({blockNumber:b.number})).hash,b.hash))throw Error('Base snapshot changed');
 return {paid,random,paymentEnabled:payment[0]===true,prices:payment.slice(1),available,pending,randomReady:typeof fee==='bigint'&&fee>=0n,fee};
}
// Read the actual shared FIFO head against the same pinned Base deployment.
export async function readAdminRandomQueue(client,config,wallet){
 if(!activationReadable(config,wallet))throw Error('Connected owner wallet required for queue status');
 const b=await client.getBlock(),read=await assertRecoveryDeployment(client,config,b.number);
 const cr=(n,a=[])=>read(config.collection,['pendingDraws','admissionClosesAt','owner'].includes(n)?flexibleAbi:recoveryAbi,n,a);
 if(!same(await cr('owner'),CREATOR_ADDRESS))throw Error('Collection owner mismatch');
 const snapshot=await readRandomQueueSnapshot(cr,b.timestamp);
 if(!same((await client.getBlock({blockNumber:b.number})).hash,b.hash))throw Error('Base snapshot changed');
 return snapshot;
}
export function adminQueuePlan(config,wallet,admin,snapshot){
 if(!activationAllowed(config,wallet,admin)||!(config.transactions||config.recoveryTransactions))throw Error('Verified administrator and recovery-enabled owner wallet required');
 if(!canAllocateBlockedQueue(snapshot)||!config.assets.some(a=>same(a.address,snapshot.draw.paymentToken)))throw Error('No verified ready draw blocking the shared queue');
 return {...recoveryPlan({id:snapshot.head,actions:{allocate:true}},'allocate'),to:config.collection};
}
// Manual allocation alone: no buyer signature, token approval, new entropy,
// cancellation, refund, claim, recipient override or change to mint controls.
export async function executeAdminQueue({client,config,wallet,getWallet,getAdmin,reviewed,storage,locks,onStatus=()=>{},onHash=()=>{}}){
 const check=()=>{const w=getWallet();if(!activationAllowed(config,w,getAdmin())||w.provider!==wallet.provider||w.source!==wallet.source||!same(w.address,wallet.address)||Date.now()-reviewed.at>90000)throw Error('Administrator, wallet or review changed');return w;};
 check();
 return executeRecoveryAction({client,config,wallet,getWallet:check,storage,locks,onStatus,onHash,prepare:async()=>{
  check();
  const fresh=await readAdminRandomQueue(client,config,wallet);
  check();
  if(!sameAllocationReview(reviewed.snapshot,fresh))throw Error('Queue head or admission changed. Refresh and review again.');
  const p=adminQueuePlan(config,wallet,getAdmin(),fresh);
  if(p.data!==reviewed.data||p.id!==reviewed.id||!same(p.to,reviewed.to))throw Error('Queue recovery changed. Refresh and review again.');
  return p;
 }});
}
export function verifyActivationReceipt(receipt,p,account){
 if(receipt.status!=='success'||!same(receipt.from,account)||!same(receipt.to,p.to))throw Error('Activation receipt mismatch');
 const events=receipt.logs.filter(l=>same(l.address,p.to)).flatMap(l=>{try{return [decodeEventLog({abi:activationAbi,topics:l.topics,data:l.data})];}catch{return [];}});
 if(!events.some(e=>e.eventName===p.event&&e.args.enabled===p.enabled))throw Error('Expected activation event missing');
}
export async function executeActivation({client,config,wallet,getWallet,getAdmin,reviewed,storage,locks,onStatus=()=>{},onHash=()=>{}}){
 const check=()=>{const w=getWallet();if(!activationAllowed(config,w,getAdmin())||w.provider!==wallet.provider||w.source!==wallet.source||!same(w.address,wallet.address)||Date.now()-reviewed.at>90000)throw Error('Administrator, wallet or review changed');return w;};
 check();if(!storage||!locks?.request)throw Error('Safe transaction locking unavailable');
 const key=flexiblePendingKey(config.collection,wallet.address);
 return locks.request(key,{ifAvailable:true},async lock=>{
  if(!lock||storage.getItem(key))throw Error('Previous transaction unresolved. Check wallet and BaseScan before retrying.');
  await assertFlexibleWallet(wallet,check);
  const fresh=await readActivation(client,config,wallet,getAdmin()),p=activationPlan(config,wallet,getAdmin(),fresh,reviewed.kind,reviewed.enabled);
  if(p.data!==reviewed.data||!same(p.to,reviewed.to)||fresh.paid!==reviewed.snapshot.paid||fresh.random!==reviewed.snapshot.random||fresh.paymentEnabled!==reviewed.snapshot.paymentEnabled||fresh.prices.some((v,i)=>v!==reviewed.snapshot.prices[i]))throw Error('Mint configuration changed. Review again.');
  const tx={account:wallet.address,to:p.to,data:p.data,value:0n};await client.call(tx);
  const [gas,gasPrice,balance,latest,pending]=await Promise.all([client.estimateGas(tx),client.getGasPrice(),client.getBalance({address:wallet.address}),client.getTransactionCount({address:wallet.address,blockTag:'latest'}),client.getTransactionCount({address:wallet.address,blockTag:'pending'})]);
  if(balance<=gas*gasPrice)throw Error('Insufficient ETH for estimated gas');if(latest!==pending)throw Error('Wallet has pending activity. No transaction requested.');
  await assertFlexibleWallet(wallet,check);check();
  const record={state:'unknown',to:p.to,dataHash:keccak256(p.data),value:'0',action:p.event,enabled:p.enabled};
  storage.setItem(key,JSON.stringify(record));onStatus('Estimated execution gas '+formatUnits(gas*gasPrice,18)+' ETH; L1 fees extra. Confirm the mint switch in your wallet.');
  let h;try{h=await wallet.provider.request({method:'eth_sendTransaction',params:[{chainId:'0x2105',from:wallet.address,to:p.to,data:p.data,value:'0x0'}]});}catch(e){if(Number(e?.code)===4001)storage.removeItem(key);throw e;}
  if(!hash(h))throw Error('Unknown submission. Do not retry.');
  storage.setItem(key,JSON.stringify({...record,state:'submitted',hash:h}));onHash(h);
  const r=await client.waitForTransactionReceipt({hash:h,confirmations:2,timeout:60000}),actual=await client.getTransaction({hash:h});
  if(!same(r.transactionHash,h)||!same(actual.hash,h)||!same(actual.from,wallet.address)||!same(actual.to,p.to)||actual.input!==p.data||actual.value!==0n)throw Error('Activation transaction identity mismatch');
  if(r.status==='reverted'){storage.removeItem(key);throw Error('Activation reverted');}
  verifyActivationReceipt(r,p,wallet.address);
  const state=await client.readContract({address:p.to,abi:flexibleAbi,functionName:p.kind==='paid'?'keyMintEnabled':'randomMintEnabled',blockNumber:r.blockNumber});if(state!==p.enabled)throw Error('Mint switch not verified');
  storage.removeItem(key);return h;
 });
}
