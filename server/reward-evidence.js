import {createPublicClient,http,parseAbi,parseAbiItem,keccak256,toHex} from 'viem';
import {base} from 'viem/chains';
const ZERO='0x'+'0'.repeat(40);
const ADDRESS=/^0x[0-9a-f]{40}$/i,HASH=/^0x[0-9a-f]{64}$/i;
const addr=a=>{if(typeof a!=='string'||!ADDRESS.test(a))throw Error('Invalid address');return a.toLowerCase();};
const hash=h=>{if(typeof h!=='string'||!HASH.test(h))throw Error('Invalid hash');return h.toLowerCase();};
const transfer=parseAbiItem('event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)');
const poolAbi=parseAbi(['function rounds(uint256) view returns (uint256 funds,uint256 closeBlock,bool finalized,bytes32 evidenceHash)','function collection() view returns (address)','function creator() view returns (address)','function rankingVerifier() view returns (address)','function countedToken(uint256) view returns (bool)','function paidPurchases() view returns (uint256)']);
const nftAbi=parseAbi(['function ownerOf(uint256) view returns (address)','function balanceOf(address) view returns (uint256)','function rewardPool() view returns (address)','function issuedCount() view returns (uint256)']);
function canonicalLog(log){
 const {from,to,tokenId}=log.args??{};
 if(log.removed||typeof tokenId!=='bigint'||tokenId<1n||typeof log.blockNumber!=='bigint'||!Number.isSafeInteger(log.logIndex)||log.logIndex<0)throw Error('Malformed transfer');
 return {block:log.blockNumber.toString(),index:log.logIndex,tx:hash(log.transactionHash),blockHash:hash(log.blockHash),id:tokenId.toString(),from:addr(from),to:addr(to)};
}
export function rankTransfers(logs,excluded=[],paidIds){
 if(!(paidIds instanceof Set))throw Error('Verified paid token set required');
 const owners=new Map(),seen=new Set(),minted=new Set(),banned=new Set(excluded.map(addr));
 let previous=null;
 for(const l of logs){
  const block=BigInt(l.block),id=BigInt(l.id).toString(),index=l.index;
  if(BigInt(id)<1n||!Number.isSafeInteger(index)||index<0||block<0n)throw Error('Invalid transfer');
  if(previous&&(block<previous.block||(block===previous.block&&index<=previous.index)))throw Error('Unordered or duplicate transfer');
  previous={block,index};
  const from=addr(l.from),to=addr(l.to);
  if(from===ZERO){if(minted.has(id)||to===ZERO)throw Error('Duplicate mint');minted.add(id);}
  else if(owners.get(id)!==from)throw Error('Incomplete ownership history');
  if(to===ZERO)owners.delete(id);else owners.set(id,to);
  const event=block.toString()+':'+index;if(seen.has(event))throw Error('Duplicate event');seen.add(event);
 }
 const wallets=new Map();
 for(const [id,owner] of owners){
  if(!wallets.has(owner))wallets.set(owner,{address:owner,islands:new Set(),editions:0});
  const w=wallets.get(owner);w.islands.add(((BigInt(id)+1n)/2n).toString());w.editions++;
 }
 for(const id of paidIds)if(!minted.has(id))throw Error('Paid token missing from issuance history');
 const eligible=new Map();
 for(const [id,owner] of owners){
  if(!paidIds.has(id))continue;
  if(!eligible.has(owner))eligible.set(owner,{address:owner,islands:new Set(),editions:0});
  const w=eligible.get(owner);w.islands.add(((BigInt(id)+1n)/2n).toString());w.editions++;
 }
 const order=(a,b)=>b.editions-a.editions||(a.address<b.address?-1:a.address>b.address?1:0);
 const rewardBalances=[...eligible.values()].map(w=>({address:w.address,islands:w.islands.size,editions:w.editions})).sort(order);
 const rows=[...wallets.values()].map(w=>({address:w.address,islands:w.islands.size,editions:w.editions})).sort((a,b)=>b.editions-a.editions||(a.address<b.address?-1:a.address>b.address?1:0));
 return {mintedCount:minted.size,mintedIds:[...minted].sort((a,b)=>BigInt(a)<BigInt(b)?-1:1),owners:[...owners.entries()].sort((a,b)=>BigInt(a[0])<BigInt(b[0])?-1:1),balances:rows,rewardBalances,ranked:rewardBalances.filter(r=>!banned.has(r.address)).slice(0,5).map(r=>r.address)};
}
const same=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error('Independent RPC disagreement');return a;};
const pair=async (clients,fn)=>same(...await Promise.all(clients.map(fn)));
export async function buildRewardEvidence({clients,collection,pool,collectionCodeHash,poolCodeHash,deploymentBlock,round,excluded=[],allowFinalized=false,chunk=2000n,maxBlocks=2000000n}){
 if(!Array.isArray(clients)||clients.length!==2||clients[0]===clients[1])throw Error('Two RPC clients required');
 collection=addr(collection);pool=addr(pool);
 collectionCodeHash=hash(collectionCodeHash);poolCodeHash=hash(poolCodeHash);
 deploymentBlock=BigInt(deploymentBlock);round=BigInt(round);chunk=BigInt(chunk);maxBlocks=BigInt(maxBlocks);
 if(round<1n||deploymentBlock<1n||chunk<1n||chunk>5000n||maxBlocks<1n)throw Error('Invalid scan parameters');
 if(await pair(clients,c=>c.getChainId())!==8453)throw Error('Wrong chain');
 const tips=await Promise.all(clients.map(async c=>{const b=await c.getBlock({blockTag:'finalized'});if(typeof b.number!=='bigint')throw Error('No finalized block');return b.number;}));
 const commonTip=tips[0]<tips[1]?tips[0]:tips[1];
 const state=await pair(clients,async c=>{
  const r=await c.readContract({address:pool,abi:poolAbi,functionName:'rounds',args:[round],blockNumber:commonTip});
  if(r[1]===0n||(!allowFinalized&&r[2])||commonTip<r[1]+256n)throw Error('Round not finalized enough or already allocated');
  const close=r[1],b=await c.getBlock({blockNumber:close});
  const [col,creator,verifier,actualPool,cc,pc,prior,issued,paid]=await Promise.all([
   c.readContract({address:pool,abi:poolAbi,functionName:'collection',blockNumber:close}),
   c.readContract({address:pool,abi:poolAbi,functionName:'creator',blockNumber:close}),
   c.readContract({address:pool,abi:poolAbi,functionName:'rankingVerifier',blockNumber:close}),
   c.readContract({address:collection,abi:nftAbi,functionName:'rewardPool',blockNumber:close}),
   c.getBytecode({address:collection,blockNumber:close}),c.getBytecode({address:pool,blockNumber:close}),
   c.getBytecode({address:collection,blockNumber:deploymentBlock-1n}),
   c.readContract({address:collection,abi:nftAbi,functionName:'issuedCount',blockNumber:close}),
   c.readContract({address:pool,abi:poolAbi,functionName:'paidPurchases',blockNumber:close})
  ]);
  if(addr(col)!==collection||addr(actualPool)!==pool||!cc||!pc||keccak256(cc)!==collectionCodeHash||keccak256(pc)!==poolCodeHash||prior&&prior!=='0x')throw Error('Contract or start block not verified');
  const deployed=await c.getBytecode({address:collection,blockNumber:deploymentBlock});if(!deployed||keccak256(deployed)!==collectionCodeHash)throw Error('Wrong deployment block');
  return {close:close.toString(),blockHash:hash(b.hash),funds:r[0].toString(),issued:issued.toString(),paid:paid.toString(),creator:addr(creator),verifier:addr(verifier)};
 });
 const close=BigInt(state.close);if(close<deploymentBlock||close-deploymentBlock+1n>maxBlocks)throw Error('Scan exceeds configured range');
 const logs=[];
 for(let start=deploymentBlock;start<=close;start+=chunk){
  const end=start+chunk-1n<close?start+chunk-1n:close;
  const page=await pair(clients,async c=>(await c.getLogs({address:collection,event:transfer,fromBlock:start,toBlock:end,strict:true})).map(canonicalLog).sort((a,b)=>BigInt(a.block)===BigInt(b.block)?a.index-b.index:BigInt(a.block)<BigInt(b.block)?-1:1));
  for(const l of page){if(BigInt(l.block)<start||BigInt(l.block)>end)throw Error('Log outside requested range');if(BigInt(l.block)===close&&l.blockHash!==state.blockHash)throw Error('Transfer snapshot block hash mismatch');logs.push(l);}
 }
 const exclusions=[...new Set([state.creator,collection,pool,...excluded.map(addr)])].sort();
 const history=rankTransfers(logs,exclusions,new Set());
 if(BigInt(history.mintedCount)!==BigInt(state.issued))throw Error('Incomplete issuance history');
 const paidIds=new Set();
 for(const id of history.mintedIds){
  const counted=await pair(clients,c=>c.readContract({address:pool,abi:poolAbi,functionName:'countedToken',args:[BigInt(id)],blockNumber:close}));
  if(typeof counted!=='boolean')throw Error('Invalid paid-token status');
  if(counted)paidIds.add(id);
 }
 if(BigInt(paidIds.size)!==BigInt(state.paid)||BigInt(state.paid)<round*100n)throw Error('Incomplete paid purchase history');
 const result=rankTransfers(logs,exclusions,paidIds);
 // Historical balances and ownerOf checks independently validate reconstructed ownership.
 for(const row of result.balances){
  const balance=await pair(clients,async c=>(await c.readContract({address:collection,abi:nftAbi,functionName:'balanceOf',args:[row.address],blockNumber:close})).toString());
  if(balance!==String(row.editions))throw Error('Historical balance mismatch');
 }
 for(const [id,owner] of result.owners){
  const actual=await pair(clients,async c=>addr(await c.readContract({address:collection,abi:nftAbi,functionName:'ownerOf',args:[BigInt(id)],blockNumber:close})));
  if(actual!==owner)throw Error('Historical ownership mismatch');
 }
 if(await pair(clients,async c=>hash((await c.getBlock({blockNumber:close})).hash))!==state.blockHash)throw Error('Snapshot changed');
 const evidence={version:3,chainId:8453,collection,pool,collectionCodeHash,poolCodeHash,deploymentBlock:deploymentBlock.toString(),round:round.toString(),...state,exclusions,logs,paidTokenIds:[...paidIds],rewardBalances:result.rewardBalances,ranked:result.ranked.concat(Array(5-result.ranked.length).fill(ZERO)),balances:result.balances};
 const evidenceHash=keccak256(toHex(JSON.stringify(evidence)));
 if(allowFinalized){
  const finalState=await pair(clients,async c=>{const r=await c.readContract({address:pool,abi:poolAbi,functionName:'rounds',args:[round],blockNumber:commonTip});return {finalized:r[2],hash:hash(r[3])};});
  if(finalState.finalized&&finalState.hash!==evidenceHash)throw Error('Published evidence differs from on-chain finalized hash');
 }
 return {evidence,evidenceHash};
}
export function rewardClients(a,b){
 if(!a||!b)throw Error('Configure two independent archival Base RPC endpoints');
 const u=new URL(a),v=new URL(b);if(u.protocol!=='https:'||v.protocol!=='https:'||u.hostname===v.hostname)throw Error('Use distinct HTTPS RPC providers');
 return [a,b].map(url=>createPublicClient({chain:base,transport:http(url,{timeout:15000,retryCount:1})}));
}
