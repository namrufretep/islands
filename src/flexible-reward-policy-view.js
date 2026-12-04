import {createPublicClient,http,encodeFunctionData} from 'viem';
import {base} from 'viem/chains';
import {CREATOR_ADDRESS,MAINNET_RPC} from './launch-config.js';
import {assertRecoveryDeployment,flexibleRewardsAbi,executeRecoveryAction} from './flexible-recovery.js';
const eq=(a,b)=>a?.toLowerCase()===b?.toLowerCase();
function percent(s){if(!/^\d{1,3}(?:\.\d{1,2})?$/.test(s))throw Error('Use percentages with at most two decimal places');const [a,b='']=s.split('.');return Number(a)*100+Number(b.padEnd(2,'0'));}
export function rewardPolicyDraft(contribution,target,shares){
 const bps=percent(contribution.trim()),n=Number(target),weights=shares.split(',').map(s=>percent(s.trim()));
 if(bps>10000||!/^\d{1,6}$/.test(target)||n<1||n>100000||weights.length<1||weights.length>10||weights.some(x=>x<=0)||weights.reduce((a,b)=>a+b,0)!==10000)throw Error('Use 0–100% contribution, 1–100000 purchases, and 1–10 positive shares totaling 100%.');
 return {bps,target:n,shares:weights};
}
export function mountRewardPolicyEditor(root,{config,getAdmin,getWallet}){
 if(!root||!config)return ()=>{};
 const panel=document.createElement('section');root.append(panel);
 panel.innerHTML='<h3>Reward rules · next round</h3><p>Current round stays unchanged. 0% pauses new contributions; paid purchases and existing claims remain tracked.</p><label>Reward contribution (%)<input value="15" inputmode="decimal"></label><label>Paid artworks per round<input value="100" inputmode="numeric"></label><label>Winner shares (%)<input value="60,25,10,3,2"></label><button type="button" class="outline" data-review>Review next-round rules</button><button type="button" class="outline" data-confirm hidden>Confirm schedule in wallet</button><p role="status" aria-live="polite"></p>';
 const [contribution,target,shares]=panel.querySelectorAll('input'),review=panel.querySelector('[data-review]'),confirm=panel.querySelector('[data-confirm]'),status=panel.querySelector('[role=status]');
 const client=createPublicClient({chain:base,transport:http(MAINNET_RPC,{retryCount:1})});
 let prepared=null,busy=false;
 const clear=()=>{prepared=null;confirm.hidden=true;status.textContent='';};
 for(const input of [contribution,target,shares])input.oninput=clear;
 async function snapshot(){
  const b=await client.getBlock(),read=await assertRecoveryDeployment(client,config,b.number);
  const round=await read(config.pool,flexibleRewardsAbi,'openRound',[]);
  const [active,scheduled]=await Promise.all([round,round+1n].map(n=>read(config.pool,flexibleRewardsAbi,'roundPolicy',[n])));
  if(!eq((await client.getBlock({blockNumber:b.number})).hash,b.hash))throw Error('Snapshot changed');
  return {round,active,scheduled};
 }
 const draft=()=>rewardPolicyDraft(contribution.value,target.value,shares.value);
 const sameDraft=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 review.onclick=async()=>{
  if(busy||!getAdmin())return;clear();busy=true;
  try{
   const w=getWallet();if(!eq(w.address,CREATOR_ADDRESS)||!w.provider)throw Error('Creator wallet required');
   const d=draft(),s=await snapshot();
   if(!getAdmin()||!sameDraft(d,draft()))throw Error('Review changed');
   prepared={w,d,s};
   status.textContent='Current round '+s.round+': '+s.active[0]/100+'% / '+s.active[1]+' purchases. Proposed round '+(s.round+1n)+': '+d.bps/100+'% / '+d.target+' purchases / '+d.shares.map(x=>x/100+'%').join(', ')+'.'+(s.scheduled[1]>0?' Replaces previously scheduled next-round rules.':'');
   confirm.hidden=!config.transactions;
   if(!config.transactions)status.textContent+=' Review only; transactions disabled.';
  }catch(e){status.textContent=e.message;}finally{busy=false;}
 };
 confirm.onclick=async()=>{
  if(busy||!prepared||!config.transactions||!getAdmin())return;
  const {w,d,s}=prepared;clear();busy=true;
  const getCurrentWallet=()=>{if(!getAdmin()||!sameDraft(d,draft()))throw Error('Administrator session or inputs changed');return getWallet();};
  try{
   const h=await executeRecoveryAction({client,config,wallet:w,getWallet:getCurrentWallet,storage:localStorage,locks:navigator.locks,onStatus:t=>status.textContent=t,onHash:h=>status.textContent='Submitted: '+h,prepare:async()=>{
    const fresh=await snapshot();
    if(fresh.round!==s.round||JSON.stringify(fresh.scheduled,(_,v)=>typeof v==='bigint'?String(v):v)!==JSON.stringify(s.scheduled,(_,v)=>typeof v==='bigint'?String(v):v))throw Error('Round or scheduled rules changed. Review again.');
    return {to:config.pool,data:encodeFunctionData({abi:flexibleRewardsAbi,functionName:'configureNextRound',args:[s.round,d.bps,d.target,d.shares]}),event:'RewardPolicyScheduled',round:s.round+1n,...d};
   }});
   status.textContent='Next-round policy confirmed on Base: '+h;
  }catch(e){status.textContent=e.shortMessage||e.message;}finally{busy=false;}
 };
 return clear;
}
