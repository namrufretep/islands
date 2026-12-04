import {createPublicClient,http,parseAbi,parseAbiItem,keccak256,toHex} from 'viem';
import {base} from 'viem/chains';
import {rankTransfers} from './reward-evidence.js';
import {CREATOR_ADDRESS,KEY_ADDRESS} from '../src/launch-config.js';
const ZERO='0x'+'0'.repeat(40);
const ADDRESS=/^0x[0-9a-f]{40}$/i,HASH=/^0x[0-9a-f]{64}$/i;
const addr=a=>{if(typeof a!=='string'||!ADDRESS.test(a))throw Error('Invalid address');return a.toLowerCase();};
const hash=h=>{if(typeof h!=='string'||!HASH.test(h))throw Error('Invalid hash');return h.toLowerCase();};
const transfer=parseAbiItem('event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)');
const poolAbi=parseAbi(['function rounds(uint256) view returns (uint256 closeBlock,bool finalized,bytes32 evidenceHash)','function collection() view returns (address)','function creator() view returns (address)','function roundPolicy(uint256) view returns (uint16,uint32,uint16[],uint256)','function funds(uint256,address) view returns (uint256)','function knownToken(address) view returns (bool)','function tokens(uint256) view returns (address)','function countedToken(uint256) view returns (bool)','function paidPurchases() view returns (uint256)']);
const nftAbi=parseAbi(['function ownerOf(uint256) view returns (address)','function balanceOf(address) view returns (uint256)','function rewardPool() view returns (address)','function issuedCount() view returns (uint256)']);
function canonicalLog(log){
 const {from,to,tokenId}=log.args??{};
 if(log.removed||typeof tokenId!=='bigint'||tokenId<1n||typeof log.blockNumber!=='bigint'||!Number.isSafeInteger(log.logIndex)||log.logIndex<0)throw Error('Malformed transfer');
 return {block:log.blockNumber.toString(),index:log.logIndex,tx:hash(log.transactionHash),blockHash:hash(log.blockHash),id:tokenId.toString(),from:addr(from),to:addr(to)};
}
const same=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error('Independent RPC disagreement');return a;};
const pair=async (clients,fn)=>same(...await Promise.all(clients.map(fn)));
export async function buildFlexibleRewardEvidence({clients,collection,pool,collectionCodeHash,poolCodeHash,deploymentBlock,round,assets,allowFinalized=false,chunk=2000n,maxBlocks=2000000n}){
 if(!Array.isArray(clients)||clients.length!==2||clients[0]===clients[1])throw Error('Two RPC clients required');
 collection=addr(collection);pool=addr(pool);
 collectionCodeHash=hash(collectionCodeHash);poolCodeHash=hash(poolCodeHash);
 if(!Array.isArray(assets)||assets.length<1||assets.length>3||assets.some(a=>a.reviewed!==true))throw Error('Reviewed assets required');
 const tokens=assets.map(a=>addr(a.address)).sort();if(new Set(tokens).size!==tokens.length||!tokens.includes(KEY_ADDRESS.toLowerCase()))throw Error('Invalid asset set');
 deploymentBlock=BigInt(deploymentBlock);round=BigInt(round);chunk=BigInt(chunk);maxBlocks=BigInt(maxBlocks);
 if(round<1n||deploymentBlock<1n||chunk<1n||chunk>5000n||maxBlocks<1n)throw Error('Invalid scan parameters');
 if(await pair(clients,c=>c.getChainId())!==8453)throw Error('Wrong chain');
 const tips=await Promise.all(clients.map(async c=>{const b=await c.getBlock({blockTag:'finalized'});if(typeof b.number!=='bigint')throw Error('No finalized block');return b.number;}));
 const commonTip=tips[0]<tips[1]?tips[0]:tips[1];
 const state=await pair(clients,async c=>{
  const r=await c.readContract({address:pool,abi:poolAbi,functionName:'rounds',args:[round],blockNumber:commonTip});
  if(r[0]===0n||(!allowFinalized&&r[1])||commonTip<r[0]+256n)throw Error('Round not finalized enough or already allocated');
  const close=r[0],b=await c.getBlock({blockNumber:close});
  const [col,creator,actualPool,cc,pc,prior,issued,paid]=await Promise.all([
   c.readContract({address:pool,abi:poolAbi,functionName:'collection',blockNumber:close}),
   c.readContract({address:pool,abi:poolAbi,functionName:'creator',blockNumber:close}),
   c.readContract({address:collection,abi:nftAbi,functionName:'rewardPool',blockNumber:close}),
   c.getBytecode({address:collection,blockNumber:close}),c.getBytecode({address:pool,blockNumber:close}),
   c.getBytecode({address:collection,blockNumber:deploymentBlock-1n}),
   c.readContract({address:collection,abi:nftAbi,functionName:'issuedCount',blockNumber:close}),
   c.readContract({address:pool,abi:poolAbi,functionName:'paidPurchases',blockNumber:close})
  ]);
  if(addr(creator)!==CREATOR_ADDRESS.toLowerCase()||addr(col)!==collection||addr(actualPool)!==pool||!cc||!pc||keccak256(cc)!==collectionCodeHash||keccak256(pc)!==poolCodeHash||prior&&prior!=='0x')throw Error('Contract or start block not verified');
  const deployed=await c.getBytecode({address:collection,blockNumber:deploymentBlock});if(!deployed||keccak256(deployed)!==collectionCodeHash)throw Error('Wrong deployment block');
  const [bps,target,shares,startPaid]=await c.readContract({address:pool,abi:poolAbi,functionName:'roundPolicy',args:[round],blockNumber:close});
  if(bps>10000||target<1||target>100000||shares.length<1||shares.length>10||shares.some(x=>x<=0)||shares.reduce((a,b)=>a+b,0)!==10000||paid<startPaid+BigInt(target))throw Error('Invalid closed round policy');
  const policy={bps,target,shares,startPaid:String(startPaid)};
  const funds={},historicalTokens=[];
  for(let i=0;i<3;i++){
   let token;try{token=addr(await c.readContract({address:pool,abi:poolAbi,functionName:'tokens',args:[BigInt(i)],blockNumber:close}));}catch(e){if(e.name!=='ContractFunctionExecutionError'||!String(e.shortMessage||e.message).includes('revert'))throw e;break;}
   if(!tokens.includes(token)||historicalTokens.includes(token))throw Error('Unreviewed or duplicate pool asset');historicalTokens.push(token);
  }
  if(historicalTokens.length===0)throw Error('No recorded payment assets');
  for(const token of historicalTokens.sort()){funds[token]=(await c.readContract({address:pool,abi:poolAbi,functionName:'funds',args:[round,token],blockNumber:close})).toString();}
  return {close:close.toString(),blockHash:hash(b.hash),funds,policy,issued:issued.toString(),paid:paid.toString(),creator:addr(creator)};
 });
 const close=BigInt(state.close);if(close<deploymentBlock||close-deploymentBlock+1n>maxBlocks)throw Error('Scan exceeds configured range');
 const logs=[];
 for(let start=deploymentBlock;start<=close;start+=chunk){
  const end=start+chunk-1n<close?start+chunk-1n:close;
  const page=await pair(clients,async c=>(await c.getLogs({address:collection,event:transfer,fromBlock:start,toBlock:end,strict:true})).map(canonicalLog).sort((a,b)=>BigInt(a.block)===BigInt(b.block)?a.index-b.index:BigInt(a.block)<BigInt(b.block)?-1:1));
  for(const l of page){if(BigInt(l.block)<start||BigInt(l.block)>end)throw Error('Log outside requested range');if(BigInt(l.block)===close&&l.blockHash!==state.blockHash)throw Error('Transfer snapshot block hash mismatch');logs.push(l);}
 }
 const exclusions=[...new Set([state.creator,collection,pool])].sort();
 const history=rankTransfers(logs,exclusions,new Set());
 if(BigInt(history.mintedCount)!==BigInt(state.issued))throw Error('Incomplete issuance history');
 const paidIds=new Set();
 for(const id of history.mintedIds){
  const counted=await pair(clients,c=>c.readContract({address:pool,abi:poolAbi,functionName:'countedToken',args:[BigInt(id)],blockNumber:close}));
  if(typeof counted!=='boolean')throw Error('Invalid paid-token status');
  if(counted)paidIds.add(id);
 }
 if(BigInt(paidIds.size)!==BigInt(state.paid)||BigInt(state.paid)<BigInt(state.policy.startPaid)+BigInt(state.policy.target))throw Error('Incomplete paid purchase history');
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
 const ranked=result.rewardBalances.filter(x=>!exclusions.includes(x.address)).slice(0,state.policy.shares.length).map(x=>x.address);
 const evidence={version:5,chainId:8453,collection,pool,collectionCodeHash,poolCodeHash,deploymentBlock:deploymentBlock.toString(),round:round.toString(),...state,exclusions,logs,paidTokenIds:[...paidIds],rewardBalances:result.rewardBalances,ranked:ranked.concat(Array(state.policy.shares.length-ranked.length).fill(ZERO)),balances:result.balances};
 const evidenceHash=keccak256(toHex(JSON.stringify(evidence)));
 if(allowFinalized){
  const finalState=await pair(clients,async c=>{const r=await c.readContract({address:pool,abi:poolAbi,functionName:'rounds',args:[round],blockNumber:commonTip});return {finalized:r[1],hash:hash(r[2])};});
  if(finalState.finalized&&finalState.hash!==evidenceHash)throw Error('Published evidence differs from on-chain finalized hash');
 }
 return {evidence,evidenceHash};
}
export function rewardClients(a,b){
 if(!a||!b)throw Error('Configure two independent archival Base RPC endpoints');
 const u=new URL(a),v=new URL(b);if(u.protocol!=='https:'||v.protocol!=='https:'||u.hostname===v.hostname)throw Error('Use distinct HTTPS RPC providers');
 return [a,b].map(url=>createPublicClient({chain:base,transport:http(url,{timeout:15000,retryCount:1})}));
}
