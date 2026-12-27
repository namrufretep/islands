const hashRe=/^0x[0-9a-f]{64}$/i;
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
export const OWNER='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1';
export const COLLECTION='0xa974c0e96393c6daf054fe0d7a9f16112eac0c8f';
export const JOURNAL='islands:world-minerals-II:8453:'+COLLECTION;
export const PACKAGE_SHA='26d21c084803f60f2751605b4056cba7f07916f8b5489fa162d965e929970acc';
const pinned=['d500e40c86e4d362babcd2eaea2e431b74bf4bc864fa9eb015ea43e6a6c95d84','48b5c22c7fc6b9de52b6b3c2ceffffdc99b30dd517cfe5dc8bfc56461ce3287c'];
const word=n=>BigInt(n).toString(16).padStart(64,'0');
const b32=/^0x[0-9a-f]{64}$/i;
const zero='0x'+'0'.repeat(64);
export const hex=n=>'0x'+BigInt(n).toString(16);
export async function digest(raw){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),v=>v.toString(16).padStart(2,'0')).join('');}
export function bytes(h){if(!/^0x(?:[a-f0-9]{2})+$/i.test(h))throw Error('Malformed hex');return Uint8Array.from(h.slice(2).match(/../g),v=>parseInt(v,16));}
export async function validatePackage(raw){
 if(await digest(raw)!==PACKAGE_SHA)throw Error('Registration package checksum mismatch. Stop.');
 const plan=JSON.parse(new TextDecoder().decode(raw));
 if(plan.chainId!==8453||plan.owner!==OWNER||plan.collection!==COLLECTION||plan.status!=='unsigned_review_only'||plan.batches.length!==2)throw Error('Package identity mismatch');
 let ids=[];
 for(const [k,b] of plan.batches.entries()){
  let data='0x2077c7c7'+word(32)+word(b.tuple.length);
  if(b.number!==k+1||b.tuple.length!==[16,9][k]||b.islands.length!==b.tuple.length||b.editions.length!==b.tuple.length*2)throw Error('Invalid batch size');
  for(let i=0;i<b.tuple.length;i++){
   const [id,r,n,s]=b.tuple[i];
   if(id!==b.islands[i]||!Number.isSafeInteger(id)||![r,n,s].every(x=>b32.test(x)&&x!==zero))throw Error('Invalid tuple');
   ids.push(id);data+=word(id)+r.slice(2)+n.slice(2)+s.slice(2);
   for(const [j,img] of [n,s].entries()){const e=b.editions[i*2+j];if(e.token!==id*2-1+j||e.imageSha256!==img||!b32.test(e.metadataHash))throw Error('Invalid edition identity');}
  }
  if(!same(data,b.calldata)||b.calldataSha256!==pinned[k]||await digest(bytes(data))!==pinned[k])throw Error('Calldata checksum mismatch');
 }
 if(JSON.stringify(ids)!==JSON.stringify(Array.from({length:25},(_,i)=>505+i)))throw Error('Incorrect island IDs');
 return plan;
}
export async function walletIdentity(provider){
 if(!provider?.request)throw Error('Open the official registration page in MetaMask browser.');
 const [accounts,chain]=await Promise.all([provider.request({method:'eth_accounts'}),provider.request({method:'eth_chainId'})]);
 if(!same(accounts?.[0],OWNER))throw Error('Select the collection owner wallet ending 10c1.');
 if(BigInt(chain)!==8453n)throw Error('Switch MetaMask to Base mainnet.');
}
export function journal(storage,plan){
 const raw=storage.getItem(JOURNAL);
 if(!raw)return null;
 const x=JSON.parse(raw);
 if(![1,2].includes(x?.number)||!['awaiting-wallet','submitted'].includes(x.state)||!/^0x[0-9a-f]+$/i.test(x.nonce)||!same(x.data,plan.batches[x.number-1].calldata)||(x.hash!==undefined&&!hashRe.test(x.hash))||(x.state==='submitted'&&!x.hash))throw Error('Registration journal invalid; do not retry.');
 return x;
}
export function getIncluded(storage,plan){
 const x=JSON.parse(storage.getItem(JOURNAL+':included')||'[]');
 if(!Array.isArray(x)||x.length>2||new Set(x.map(v=>v.number)).size!==x.length||x.some(v=>![1,2].includes(v.number)||!same(v.data,plan.batches[v.number-1].calldata)||!hashRe.test(v.hash)||!hashRe.test(v.blockHash)||!/^0x[0-9a-f]+$/i.test(v.block)||!/^0x[0-9a-f]+$/i.test(v.nonce)))throw Error('Receipt journal invalid; stop.');
 return x;
}
export function storeIncluded(storage,plan,entry){
 const entries=getIncluded(storage,plan).filter(x=>x.number!==entry.number);
 storage.setItem(JOURNAL+':included',JSON.stringify([...entries,entry]));
 storage.removeItem(JOURNAL);
}
export function attachHash(storage,plan,h){
 const j=journal(storage,plan);
 if(!j||!hashRe.test(h)||j.hash&&!same(j.hash,h))throw Error('Invalid or different transaction hash. Check MetaMask history.');
 storage.setItem(JOURNAL,JSON.stringify({...j,hash:h.toLowerCase(),state:'submitted'}));
}
export async function withLock(lockManager,fn){
 if(!lockManager?.request)throw Error('Safe cross-tab wallet locking unavailable. Do not retry in multiple tabs.');
 return lockManager.request(JOURNAL,{ifAvailable:true},async lock=>{if(!lock)throw Error('Registration active in another tab.');return fn();});
}
export function nextBatch(states,includedNumbers=[]){
 if(states.length!==2||states.some(s=>!['empty','included','finalized'].includes(s)))throw Error('Partial or conflicting registration. Stop.');
 if(states[0]==='empty'&&states[1]!=='empty')throw Error('Unexpected batch order. Stop.');
 if(states[0]==='empty')return 1;
 if(states[1]==='empty'&&(states[0]==='finalized'||includedNumbers.includes(1)))return 2;
 return null;
}
export async function sendBatch({provider,storage,lockManager,plan,number,fresh,stillAuthorized}){
 return withLock(lockManager,async()=>{
  if(journal(storage,plan))throw Error('Previous registration unresolved. Do not send again.');
  await walletIdentity(provider);
  const batch=plan.batches[number-1];if(!batch||batch.number!==number||await digest(bytes(batch.calldata))!==pinned[number-1])throw Error('Batch checksum mismatch');
  const nonce=await fresh(batch);
  await walletIdentity(provider);
  if(!stillAuthorized()||journal(storage,plan))throw Error('Wallet or review changed; repeat review.');
  const tx={from:OWNER,to:COLLECTION,value:'0x0',data:batch.calldata,nonce:hex(nonce)};
  // Persist before the request. Any ambiguous error must remain locked.
  const entry={number,nonce:tx.nonce,data:tx.data,state:'awaiting-wallet'};
  storage.setItem(JOURNAL,JSON.stringify(entry));
  try{
   const h=await provider.request({method:'eth_sendTransaction',params:[tx]});
   if(!hashRe.test(h))throw Error('Missing transaction hash');
   storage.setItem(JOURNAL,JSON.stringify({...entry,hash:h.toLowerCase(),state:'submitted'}));
   return h.toLowerCase();
  }catch(e){
   if(e?.code===4001){storage.removeItem(JOURNAL);throw Error('You rejected the wallet request. No transaction submitted.');}
   throw Error('Submission uncertain. Check MetaMask activity and verify its transaction hash. Never repeat an uncertain transaction.');
  }
 });
}
export async function receiptEvidence({pair,rpc,entry,at,plan}){
 const b=plan.batches[entry.number-1];
 if(!b||!same(entry.data,b.calldata)||!hashRe.test(entry.hash))throw Error('Receipt identity invalid.');
 return pair(async u=>{
  const [t,r]=await Promise.all([rpc(u,'eth_getTransactionByHash',[entry.hash]),rpc(u,'eth_getTransactionReceipt',[entry.hash])]);
  if(!t||!r||!r.blockNumber||BigInt(r.blockNumber)>BigInt(at))throw Error('Receipt not included in both checked chain heads yet. Wait and recheck.');
  if(!same(t.hash,entry.hash)||!same(r.transactionHash,entry.hash)||!same(t.from,OWNER)||!same(t.to,COLLECTION)||!same(t.input,b.calldata)||BigInt(t.value)!==0n||BigInt(t.nonce)!==BigInt(entry.nonce)||BigInt(t.blockNumber)!==BigInt(r.blockNumber)||!same(t.blockHash,r.blockHash)||!hashRe.test(r.blockHash))throw Error('Transaction does not match the reviewed registration. Stop.');
  const block=await rpc(u,'eth_getBlockByNumber',[r.blockNumber,false]);if(!same(block?.hash,r.blockHash))throw Error('Receipt block changed. Stop.');
  const status=BigInt(r.status);
  if(status!==0n&&status!==1n)throw Error('Invalid receipt status.');
  return {block:r.blockNumber,blockHash:r.blockHash.toLowerCase(),success:status===1n};
 });
}
export function feeEth(wei){const n=BigInt(wei);return (n/10n**18n).toString()+'.'+(n%10n**18n).toString().padStart(18,'0').replace(/0+$/,'').padEnd(1,'0');}
