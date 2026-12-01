// Read-only selection of the oldest completed, unapproved round.
import {parseAbi,keccak256} from 'viem';
const abi=parseAbi(['function paidPurchases() view returns (uint256)','function rounds(uint256) view returns (uint256 funds,uint256 closeBlock,bool finalized,bytes32 evidenceHash)']);
export async function nextRewardRound({clients,policy,maxRounds=10000n}){
 if(!Array.isArray(clients)||clients.length!==2||clients[0]===clients[1])throw Error('Two RPC clients required');
 const tips=await Promise.all(clients.map(async c=>{if(await c.getChainId()!==8453)throw Error('Wrong chain');const b=await c.getBlock({blockTag:'finalized'});if(typeof b.number!=='bigint')throw Error('No finalized block');return b.number;}));
 const blockNumber=tips[0]<tips[1]?tips[0]:tips[1];
 const pair=async fn=>{const [a,b]=await Promise.all(clients.map(fn));if(JSON.stringify(a,(_,v)=>typeof v==='bigint'?String(v):v)!==JSON.stringify(b,(_,v)=>typeof v==='bigint'?String(v):v))throw Error('RPC disagreement');return a;};
 for(const [address,expected] of [[policy.collection,policy.collectionCodeHash],[policy.pool,policy.poolCodeHash]]){
  const code=await pair(c=>c.getBytecode({address,blockNumber}));if(!code||keccak256(code)!==expected)throw Error('Contract identity mismatch');
 }
 const read=(functionName,args=[])=>pair(c=>c.readContract({address:policy.pool,abi,functionName,args,blockNumber}));
 const last=(await read('paidPurchases'))/100n;if(last>maxRounds)throw Error('Round scan limit exceeded');
 for(let i=1n;i<=last;i++){
  const [,close,done]=await read('rounds',[i]);
  if(!done)return close>0n&&blockNumber>=close+256n?String(i):null;
 }
 return null;
}
