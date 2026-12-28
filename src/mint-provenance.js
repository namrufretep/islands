import {parseAbiItem,decodeEventLog,zeroAddress} from 'viem';
import {canonicalTokenId} from './launch-config.js';
import {creatorMintAbi} from './creator-mint.js';
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const wallet=a=>/^0x[0-9a-f]{40}$/i.test(a||'')&&!same(a,zeroAddress);
const transfer=parseAbiItem('event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)');
const firstHash='0xdd5c85090fbefd8c245fee072ed792d95563f987f09e6a2e40da9db44e18474b';
const start=66189300n;
// Minted by denotes the paid mint payer or the original unpaid issuance recipient.
function mintEventEvidence(receipt,collection,tokenId){
 if(receipt?.status!=='success')return null;
 const events=receipt.logs.filter(l=>same(l.address,collection)).flatMap(l=>{try{return [{...decodeEventLog({abi:creatorMintAbi,topics:l.topics,data:l.data}),logIndex:l.logIndex}];}catch{return [];}});
 const m=events.filter(e=>e.eventName==='Transfer'&&same(e.args.from,zeroAddress)&&e.args.tokenId===tokenId);
 if(m.length!==1||!wallet(m[0].args.to))return null;
 const paid=events.filter(e=>e.eventName==='PaidMint'&&e.args.tokenId===tokenId&&same(e.args.recipient,m[0].args.to));
 const minter=paid.length===1&&wallet(paid[0].args.payer)?paid[0].args.payer.toLowerCase():paid.length===0?m[0].args.to.toLowerCase():null;
 if(!minter)return null;
 return {minter,logIndex:Number.isSafeInteger(m[0].logIndex)&&m[0].logIndex>=0?m[0].logIndex:null};
}
export function mintRecipient(receipt,collection,tokenId){return mintEventEvidence(receipt,collection,tokenId)?.minter??null;}
// Explorer is only a transaction locator; a canonical Base receipt is still mandatory.
export async function indexedMintHashes(collection,tokenId,fetcher=fetch){
 const url='https://base.blockscout.com/api/v2/tokens/'+collection+'/instances/'+tokenId+'/transfers';
 let query='';
 for(let page=0;page<4;page++){
  const response=await fetcher(url+query,{signal:AbortSignal.timeout(6000)});
  if(!response.ok)return [];
  const data=await response.json();if(!Array.isArray(data.items))return [];
  const hashes=data.items.filter(x=>same(x.from?.hash,zeroAddress)&&/^0x[0-9a-f]{64}$/i.test(x.transaction_hash||'')).map(x=>x.transaction_hash);
  if(hashes.length)return [...new Set(hashes)];
  if(!data.next_page_params||typeof data.next_page_params!=='object')return [];
  query='?'+new URLSearchParams(Object.entries(data.next_page_params).filter(([k,v])=>typeof v==='string'||typeof v==='number').map(([k,v])=>[k,String(v)]));
 }
 return [];
}
export async function readMintHistory(client,config,inventory,{fetcher=fetch}={}){const out=new Map(),ids=[...inventory.ownership.keys()],block=await client.getBlock({blockNumber:inventory.block});if(!ids.length)return out;
 const check=async(id,h)=>{const r=await client.getTransactionReceipt({hash:h});if(r.blockNumber>inventory.block||!same(r.transactionHash,h)||!same((await client.getBlock({blockNumber:r.blockNumber})).hash,r.blockHash))return;const evidence=mintEventEvidence(r,config.collection,BigInt(canonicalTokenId(id)));if(evidence&&typeof r.blockNumber==='bigint'&&r.blockNumber>0n)out.set(id,{...evidence,blockNumber:r.blockNumber});};
 if(ids.includes('000001-N'))try{await check('000001-N',firstHash);}catch{}
 const missing=new Map(ids.filter(id=>!out.has(id)).map(id=>[BigInt(canonicalTokenId(id)),id]));let budget=64;
 async function scan(from,to,split=true){if(!missing.size||budget--<=0)return;let logs;try{logs=await client.getLogs({address:config.collection,event:transfer,args:{from:zeroAddress,tokenId:[...missing.keys()]},fromBlock:from,toBlock:to,strict:true});}catch{if(split&&from<to){const mid=(from+to)/2n;await scan(mid+1n,to);await scan(from,mid);}return;}
 for(const log of logs){const id=missing.get(log.args.tokenId);if(id&&wallet(log.args.to)&&!log.removed){try{await check(id,log.transactionHash);if(out.has(id))missing.delete(log.args.tokenId);}catch{}}}}
 // Search the most recent window first so newer issuance is discovered regardless
 // of the token IDs or the explorer's pagination. This is bounded and best effort.
 if(missing.size&&inventory.block>=start){const from=inventory.block-2047n>start?inventory.block-2047n:start;await scan(from,inventory.block,false);}
 // Resolve indexed transaction candidates before broad RPC history scans.
 const indexed=[...missing.entries()].slice(0,40);
 for(let i=0;i<indexed.length;i+=4)await Promise.all(indexed.slice(i,i+4).map(async([tokenId,id])=>{
  try{for(const h of await indexedMintHashes(config.collection,tokenId,fetcher)){await check(id,h);if(out.has(id)){missing.delete(tokenId);break;}}}catch{}
 }));
 // Prioritize a small recent window; expand backwards without rescanning completed ranges.
 let upper=inventory.block,span=2048n;
 while(missing.size&&budget>0&&upper>=start){const lower=upper-span+1n>start?upper-span+1n:start;await scan(lower,upper);upper=lower-1n;span*=2n;}
 if(!same((await client.getBlock({blockNumber:inventory.block})).hash,block.hash))return new Map();return out;}

// Preserve the original minter-only API for callers that do not need ordering.
export async function readMintProvenance(client,config,inventory,options){const records=await readMintHistory(client,config,inventory,options);return new Map([...records].map(([id,evidence])=>[id,evidence.minter]));}
