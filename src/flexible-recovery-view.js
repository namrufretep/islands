import {createPublicClient,http,formatUnits,encodeFunctionData} from 'viem';
import {base} from 'viem/chains';
import {MAINNET_RPC} from './launch-config.js';
import {readRecovery,recoveryPlan,readFlexibleRewards,flexibleRewardsAbi,executeRecoveryAction} from './flexible-recovery.js';
const same=(a,b)=>a?.toLowerCase()===b?.toLowerCase();
export function mountFlexibleRecovery({root,rewards,config,getWallet,onConnect}){
 if(!root||!rewards||!config)return;
 const client=createPublicClient({chain:base,transport:http(MAINNET_RPC,{retryCount:1})});
 root.hidden=false;rewards.hidden=false;
 root.innerHTML='<h2>My Mint Requests</h2><p>Recover the original result, not a new draw. Refunds retain the original payment asset. Gas and oracle fees are separate.</p><label>Request ID <input inputmode="numeric" placeholder="Active request"></label><button type="button" class="outline" data-refresh>Check requests</button><p role="status" aria-live="polite"></p><div data-actions></div>';
 rewards.innerHTML='<h2>Collector Rewards</h2><p>Round rules are fixed for the current round; balances remain separate by payment asset.</p><button type="button" class="outline" data-refresh>Refresh rewards</button><p role="status" aria-live="polite"></p><div data-actions></div>';
 const input=root.querySelector('input'),rs=root.querySelector('[role=status]'),ra=root.querySelector('[data-actions]'),ps=rewards.querySelector('[role=status]'),pa=rewards.querySelector('[data-actions]');
 let busy=false,version=0;
 const invalidate=()=>{version++;ra.replaceChildren();pa.replaceChildren();};
 input.oninput=invalidate;
 function addButton(parent,label,fn){const b=document.createElement('button');b.type='button';b.className='outline';b.textContent=label;b.onclick=fn;parent.append(b);}
 function wallet(){const w=getWallet();if(!w.provider||!w.address){onConnect?.();throw Error('Connect wallet first');}return w;}
 function amount(a,n){return formatUnits(n,a.decimals)+' '+a.label;}
 async function send(w,prepare,status,refreshOwnership=false){
  if(busy||!(config.transactions||config.recoveryTransactions))return;busy=true;invalidate();
  try{
   const h=await executeRecoveryAction({client,config,wallet:w,getWallet,storage:localStorage,locks:navigator.locks,prepare,onStatus:t=>status.textContent=t,onHash:h=>status.textContent='Submitted: '+h});if(refreshOwnership)document.dispatchEvent(new Event('islands-mint-confirmed'));
   status.textContent='Confirmed on Base. Refresh the status. ';const a=document.createElement('a');a.href='https://basescan.org/tx/'+h;a.target='_blank';a.rel='noopener noreferrer';a.textContent='View transaction';status.append(a);
  }catch(e){status.textContent=e.shortMessage||e.message||'Transaction not confirmed';}finally{busy=false;}
 }
 root.querySelector('[data-refresh]').onclick=async()=>{
  if(busy)return;busy=true;invalidate();const ticket=version;rs.textContent='Reading Base…';
  try{
   const w=wallet(),s=await readRecovery(client,config,w.address,input.value.trim());
   if(ticket!==version||!same(w.address,getWallet().address))throw Error('Wallet or request changed');
   if(s.id>0n)input.value=String(s.id);
   const asset=config.assets.find(a=>same(a.address,s.draw?.paymentToken));
   rs.textContent=s.actions.own?'Request #'+s.id+' · '+amount(asset,s.draw.price)+' · '+(s.draw.ready?'original randomness received':s.status===3?'callback failed — recover original proof':s.status===null?'oracle status unavailable':'waiting for randomness')+(s.id!==s.head?' · waiting for earlier requests':''):s.actions.ownClaim?'Island #'+s.claim[0]+' allocated; ready to claim.':'No active request or allocated claim found.';
   for(const a of s.refunds)if(a.amount>0n)rs.textContent+=' Refund available: '+amount(a,a.amount)+'.';
   if(!(config.transactions||config.recoveryTransactions))return;
   const act=(action,token,proof=[])=>send(w,async()=>{
    const fresh=await readRecovery(client,config,w.address,s.id>0n?String(s.id):'');
    const old=recoveryPlan(s,action,token,proof),next=recoveryPlan(fresh,action,token,proof);
    if(old.data!==next.data||old.id!==next.id||old.amount!==next.amount)throw Error('Recovery status changed. Refresh.');
    return {...next,to:config.collection};
   },rs,action==='claim');
   if(s.actions.allocate)addButton(ra,'Allocate original result',()=>act('allocate'));
   if(s.actions.expire)addButton(ra,'Mark timed-out request refundable',()=>act('expire'));
   if(s.actions.ownClaim)addButton(ra,'Claim allocated island',()=>act('claim'));
   for(const a of s.refunds)if(a.amount>0n)addButton(ra,'Withdraw '+amount(a,a.amount),()=>act('refund',a.address));
   if(s.actions.recover){
    const link=document.createElement('a');link.href='https://entropy-explorer.pyth.network/';link.target='_blank';link.rel='noopener noreferrer';link.textContent='Find original Pyth proof';ra.append(link);
    const fields=['Original user contribution','Original provider contribution'].map(label=>{const el=document.createElement('input');el.placeholder=label;el.setAttribute('aria-label',label);ra.append(el);return el;});
    addButton(ra,'Recover same request',()=>act('recover',undefined,fields.map(x=>x.value.trim())));
   }
  }catch(e){rs.textContent=e.shortMessage||e.message||'Recovery unavailable';}finally{busy=false;}
 };
 rewards.querySelector('[data-refresh]').onclick=async()=>{
  if(busy)return;busy=true;invalidate();const ticket=version;ps.textContent='Reading reward pool…';
  try{
   const w=getWallet(),s=await readFlexibleRewards(client,config,w.address);
   if(ticket!==version||!same(w.address,getWallet().address))throw Error('Wallet changed');
   ps.textContent='Round '+s.round+' · '+s.paid+' paid artworks · '+s.remaining+' until next reward round · '+s.target+' purchases per round · '+s.bps/100+'% reward contribution · '+s.shares.length+' winners.';
   for(const a of s.assets){
    const line=document.createElement('p');line.textContent=a.label+' pool: '+amount(a,a.fund)+' · Your claimable reward: '+amount(a,a.claimable);pa.append(line);
    if((config.transactions||config.recoveryTransactions)&&w.provider&&a.claimable>0n)addButton(pa,'Claim '+amount(a,a.claimable),()=>send(w,async()=>{
     const fresh=await readFlexibleRewards(client,config,w.address),b=fresh.assets.find(x=>same(x.address,a.address));
     if(b?.claimable!==a.claimable)throw Error('Reward changed. Refresh.');
     return {to:config.pool,data:encodeFunctionData({abi:flexibleRewardsAbi,functionName:'claim',args:[a.address]}),event:'PrizeClaimed',token:a.address,amount:a.claimable};
    },ps));
   }
  }catch(e){ps.textContent=e.shortMessage||e.message||'Reward pool unavailable';}finally{busy=false;}
 };
}
