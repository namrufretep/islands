import {keccak256,toHex,zeroAddress,parseAbi,encodeFunctionData} from 'viem';
import {rankTransfers} from '../server/reward-evidence.js';
import {CREATOR_ADDRESS} from './launch-config.js';
const eq=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const uint=x=>{if(typeof x!=='string'||!/^\d{1,78}$/.test(x)||BigInt(x)>=2n**256n)throw Error('Invalid integer');return BigInt(x);};
const abi=parseAbi(['function finalize(uint256,address[5],bytes32)','function rounds(uint256) view returns (uint256 closeBlock,bool finalized,bytes32 evidenceHash)','function funds(uint256,address) view returns (uint256)']);
export function reviewFlexibleEvidence(bundle,config){
 const {evidence:e,evidenceHash}=bundle??{};
 if(!e||e.version!==4||e.chainId!==8453||!eq(e.collection,config.collection)||!eq(e.pool,config.pool)||!eq(e.creator,CREATOR_ADDRESS)||!eq(e.collectionCodeHash,config.collectionCodeHash)||!eq(e.poolCodeHash,config.poolCodeHash)||keccak256(toHex(JSON.stringify(e)))!==evidenceHash)throw Error('Evidence identity or hash mismatch');
 const exclusions=[...new Set([CREATOR_ADDRESS,config.collection,config.pool].map(a=>a.toLowerCase()))].sort();
 if(JSON.stringify(exclusions)!==JSON.stringify(e.exclusions))throw Error('Exclusion policy mismatch');
 const round=uint(e.round),close=uint(e.close),start=uint(e.deploymentBlock);
 if(round===0n||start===0n||close<start||!Array.isArray(e.logs)||!Array.isArray(e.paidTokenIds))throw Error('Incomplete evidence');
 const paid=new Set(e.paidTokenIds);
 if(paid.size!==e.paidTokenIds.length||BigInt(paid.size)!==uint(e.paid)||uint(e.paid)<round*100n)throw Error('Incomplete paid history');
 const r=rankTransfers(e.logs,exclusions,paid);
 if(BigInt(r.mintedCount)!==uint(e.issued)||e.logs.some(l=>uint(l.block)<start||uint(l.block)>close))throw Error('Incomplete ownership snapshot');
 const winners=r.ranked.concat(Array(5-r.ranked.length).fill(zeroAddress));
 if(JSON.stringify(winners)!==JSON.stringify(e.ranked))throw Error('Ranking mismatch');
 if(!e.funds||typeof e.funds!=='object'||Array.isArray(e.funds)||Object.keys(e.funds).length<1)throw Error('Missing funds');
 const shares=[60n,25n,10n,3n,2n];
 const assets=Object.entries(e.funds).map(([token,raw])=>{
  const asset=config.assets.find(a=>eq(a.address,token));if(!asset)throw Error('Unreviewed reward asset');
  const funds=uint(raw),allocation=winners.map((winner,i)=>({winner,rank:i+1,amount:winner===zeroAddress?0n:funds*shares[i]/100n}));
  return {...asset,funds,allocation,carry:funds-allocation.reduce((n,a)=>n+a.amount,0n)};
 });
 return {round,close,winners,assets,evidenceHash,data:encodeFunctionData({abi,functionName:'finalize',args:[round,winners,evidenceHash]})};
}
// Funds can change through carry from a preceding round after snapshot close.
// Reject changed balances rather than approving a stale allocation.
export async function assertFlexibleReviewCurrent(client,config,review){
 const read=(name,args)=>client.readContract({address:config.pool,abi,functionName:name,args});
 const state=await read('rounds',[review.round]);
 if(state[0]!==review.close||state[1])throw Error('Round changed or already finalized');
 if(await client.getBlockNumber()<review.close+256n)throw Error('Round immature');
 for(const asset of config.assets){
  const current=await read('funds',[review.round,asset.address]);
  const expected=review.assets.find(a=>eq(a.address,asset.address))?.funds??0n;
  if(current!==expected)throw Error('Reward funds changed; regenerate reviewed evidence');
 }
}
export function mountFlexibleRewardReview(root,{config,getAdmin}){
 if(!root||!config)return ()=>{};
 root.innerHTML='<h3>Collector reward approval · review only</h3><p>Paste the independently generated evidence JSON. No wallet transaction is sent.</p><textarea aria-label="Reward evidence JSON" placeholder="Evidence bundle JSON"></textarea><button type="button" class="outline">Review ranking and payouts</button><p role="status" aria-live="polite"></p>';
 const input=root.querySelector('textarea'),status=root.querySelector('[role=status]');
 const reset=()=>{input.value='';status.textContent='';};
 root.querySelector('button').onclick=()=>{
  if(!getAdmin()){reset();return;}
  try{
   if(input.value.length>3000000)throw Error('Evidence too large');
   const r=reviewFlexibleEvidence(JSON.parse(input.value),config);
   status.textContent='Round '+r.round+' · Top 5: '+r.winners.join(' / ')+' · '+r.assets.map(a=>a.label+': '+a.allocation.map(x=>String(x.amount)).join(' / ')+' atoms; carry '+a.carry).join(' | ')+' · Unsigned draft; independent review and current balances required.';
  }catch(e){status.textContent=e.message;}
 };
 return reset;
}
