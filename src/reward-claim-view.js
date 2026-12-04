import {createPublicClient,createWalletClient,http,custom,parseAbi,keccak256,formatUnits,isAddress} from 'viem';
import {base} from 'viem/chains';
import {assertRewardBinding,guardedWalletSubmission} from './key-checkout.js';
import {CREATOR_ADDRESS,MAINNET_RPC} from './launch-config.js';
const abi=parseAbi(['function paidPurchases() view returns (uint256)','function openRound() view returns (uint256)','function rounds(uint256) view returns (uint256 funds,uint256 closeBlock,bool finalized,bytes32 evidenceHash)','function claimable(address) view returns (uint256)','function claim()','event PrizeClaimed(address indexed winner,uint256 amount)']);
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const amount=n=>formatUnits(n,18)+' $KEY';
export function canClaimReward(account,claimable){return typeof account==='string'&&isAddress(account)&&!same(account,CREATOR_ADDRESS)&&typeof claimable==='bigint'&&claimable>0n;}
export function mountRewardClaim(root,{config,getWallet,onConnect}){
 if(!root)return;
 root.innerHTML='<p>Every completed round requires one Creator approval. Winners claim their own rewards; the creator is not eligible.</p><p id="rewardClaimProgress" aria-live="polite"></p><p id="rewardClaimStatus" role="status" aria-live="polite"></p><button id="rewardClaimRefresh" type="button" class="outline">Check my rewards</button> <button id="rewardClaimSend" type="button" class="outline" hidden>Claim Reward</button>';
 const el=id=>root.querySelector('#'+id),progress=el('rewardClaimProgress'),status=el('rewardClaimStatus'),refresh=el('rewardClaimRefresh'),send=el('rewardClaimSend');
 if(!config){status.textContent='Reward Pool not enabled yet.';refresh.disabled=true;return;}
 const client=createPublicClient({chain:base,transport:http(MAINNET_RPC,{retryCount:1})});
 const read=(functionName,args=[])=>client.readContract({address:config.pool,abi,functionName,args});
 let snapshot=null,busy=false;
 const lockKey=account=>'islands:reward-claim:8453:'+config.pool.toLowerCase()+':'+account.toLowerCase();
 function lock(v){busy=v;refresh.disabled=v;send.disabled=v;}
 async function assertBinding(){const code=await client.getBytecode({address:config.collection});if(!code||!same(keccak256(code),config.codeHash))throw Error('Collection identity mismatch.');await assertRewardBinding(client,config);}
 async function assertWallet(w){const current=getWallet();if(!w.provider||!same(w.address,current.address)||w.provider!==current.provider||BigInt(await w.provider.request({method:'eth_chainId'}))!==8453n||!same((await w.provider.request({method:'eth_accounts'}))?.[0],w.address))throw Error('Connect the original wallet on Base.');}
 async function pending(w){const key=lockKey(w.address),hash=localStorage.getItem(key);if(!hash)return false;if(!/^0x[0-9a-f]{64}$/i.test(hash))throw Error('Unknown previous submission. Check wallet history before retrying.');const receipt=await client.getTransactionReceipt({hash});if(!same(receipt.from,w.address)||!same(receipt.to,config.pool))throw Error('Previous transaction identity mismatch.');localStorage.removeItem(key);return true;}
 async function check(){
  if(busy)return;lock(true);snapshot=null;send.hidden=true;
  try{
   await assertBinding();
   const [paid,round]=await Promise.all([read('paidPurchases'),read('openRound')]);
   const [funds]=await read('rounds',[round]);
   progress.textContent='Round '+round+' · '+paid%100n+'/100 paid mints · '+amount(funds)+' in open round.';
   const w=getWallet();if(!w.provider||!isAddress(w.address||'')){status.textContent='Connect your wallet to check claimable rewards.';onConnect?.();return;}
   await assertWallet(w);await pending(w);
   const claimable=await read('claimable',[w.address]);await assertWallet(w);
   status.textContent=same(w.address,CREATOR_ADDRESS)?'Creator — not eligible for rewards.':'Available to claim: '+amount(claimable)+'.';
   if(canClaimReward(w.address,claimable)){snapshot={w,claimable};send.hidden=false;}
  }catch(e){status.textContent=e.shortMessage||e.message||'Reward check unavailable.';}finally{lock(false);}
 }
 refresh.onclick=check;
 send.onclick=async()=>{
  if(busy||!snapshot)return;const s=snapshot;snapshot=null;send.hidden=true;lock(true);
  try{
   await assertBinding();await assertWallet(s.w);
   if(await pending(s.w))throw Error('Previous claim confirmed. Check rewards again.');
   const current=await read('claimable',[s.w.address]);if(current!==s.claimable||!canClaimReward(s.w.address,current))throw Error('Claimable amount changed. Check rewards again.');
   const {request}=await client.simulateContract({address:config.pool,abi,functionName:'claim',account:s.w.address});
   await assertWallet(s.w);
   const wallet=createWalletClient({account:s.w.address,chain:base,transport:custom(s.w.provider)});
   status.textContent='Confirm claim of '+amount(current)+' in your wallet. Network gas only; no KEY approval.';
   const hash=await guardedWalletSubmission({storage:localStorage,key:lockKey(s.w.address),send:()=>wallet.writeContract(request)});
   status.textContent='Claim submitted: '+hash;
   const receipt=await client.waitForTransactionReceipt({hash,timeout:60000});
   if(!same(receipt.from,s.w.address)||!same(receipt.to,config.pool))throw Error('Receipt identity mismatch.');
   localStorage.removeItem(lockKey(s.w.address));
   status.textContent=receipt.status==='success'?'Claim confirmed on Base. Check rewards again.':'Claim reverted. Check rewards again.';
  }catch(e){status.textContent=(e.shortMessage||e.message||'Claim not confirmed.')+' Check your wallet before retrying.';}finally{lock(false);}
 };
}
