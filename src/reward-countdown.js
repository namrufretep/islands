import {createPublicClient,http,parseAbi,keccak256,formatUnits} from 'viem';
import {base} from 'viem/chains';
import {assertRewardBinding} from './key-checkout.js';
import {MAINNET_RPC} from './launch-config.js';
const abi=parseAbi(['function paidPurchases() view returns (uint256)','function openRound() view returns (uint256)','function rounds(uint256) view returns (uint256 funds,uint256 closeBlock,bool finalized,bytes32 evidenceHash)']);
export function rewardCountdown(paidPurchases,openRound){
 if(typeof paidPurchases!=='bigint'||paidPurchases<0n||typeof openRound!=='bigint'||openRound!==paidPurchases/100n+1n)throw Error('Reward counter mismatch');
 const completed=Number(paidPurchases%100n);
 return {round:openRound,completed,remaining:100-completed,target:openRound*100n};
}
export function mountRewardCountdown(root,{config}){
 if(!root)return {refresh:()=>{}};
 root.innerHTML='<div class="reward-countdown-head"><strong>Next Collector Rewards</strong><small id="rewardCountdownRound"></small></div><div class="reward-countdown-number" id="rewardCountdownNumber">—</div><p id="rewardCountdownText">Every 100 completed paid artworks</p><progress id="rewardCountdownBar" max="100" aria-label="Progress towards next reward round" hidden></progress><div class="reward-countdown-head"><small id="rewardCountdownPaid"></small><small id="rewardCountdownPool"></small></div><small id="rewardCountdownState" role="status" aria-live="polite"></small>';
 const el=id=>root.querySelector('#'+id),number=el('rewardCountdownNumber'),round=el('rewardCountdownRound'),label=el('rewardCountdownText'),bar=el('rewardCountdownBar'),paid=el('rewardCountdownPaid'),pool=el('rewardCountdownPool'),status=el('rewardCountdownState');
 const unavailable=message=>{number.textContent='—';round.textContent='';label.textContent='Every 100 completed paid artworks';bar.hidden=true;bar.removeAttribute('value');paid.textContent='';pool.textContent='';status.textContent=message;};
 if(!config){unavailable('Reward Pool not enabled yet.');return {refresh:()=>{}};}
 const client=createPublicClient({chain:base,transport:http(MAINNET_RPC,{retryCount:1})});
 let busy=false;
 async function refresh(){
  if(busy||document.hidden||root.closest('.page')?.hidden)return;
  busy=true;
  try{
   if(await client.getChainId()!==8453)throw Error('Wrong chain');
   const block=await client.getBlock({blockTag:'finalized'});if(typeof block.number!=='bigint'||!block.hash)throw Error('Finalized block unavailable');
   const blockNumber=block.number;
   const code=await client.getBytecode({address:config.collection,blockNumber});
   if(!code||keccak256(code).toLowerCase()!==config.codeHash.toLowerCase())throw Error('Collection identity mismatch');
   await assertRewardBinding(client,config,{blockNumber});
   const read=(functionName,args=[])=>client.readContract({address:config.pool,abi,functionName,args,blockNumber});
   const [count,open]=await Promise.all([read('paidPurchases'),read('openRound')]);
   const state=rewardCountdown(count,open);
   const [[funds],previous]=await Promise.all([read('rounds',[open]),open>1n?read('rounds',[open-1n]):Promise.resolve(null)]);
   if((await client.getBlock({blockNumber})).hash!==block.hash)throw Error('Snapshot changed');
   number.textContent=String(state.remaining);round.textContent='Round '+state.round.toString();
   label.textContent=state.remaining===1?'artwork mint until next reward round':'artwork mints until next reward round';
   bar.value=state.completed;bar.hidden=false;
   paid.textContent=state.completed+' / 100 paid artworks';
   pool.textContent=formatUnits(funds,18)+' $KEY in this round';
   status.textContent=previous&&!previous[2]?'Previous round reached 100; awaiting Creator approval. Progress uses finalized Base data.':'Progress uses finalized Base data. Winners claim after Creator approval.';
  }catch{unavailable('Live reward progress temporarily unavailable.');}finally{busy=false;}
 }
 const onVisible=()=>{if(!document.hidden)void refresh();};
 document.addEventListener('visibilitychange',onVisible);
 document.addEventListener('islands-page-changed',onVisible);
 const timer=setInterval(onVisible,30000);
 void refresh();
 return {refresh,dispose:()=>{clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);document.removeEventListener('islands-page-changed',onVisible);}};
}
