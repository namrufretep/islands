import {createPublicClient,createWalletClient,http,custom,parseAbi,keccak256,formatUnits,zeroAddress} from 'viem';
import {base} from 'viem/chains';
import {assertRewardBinding,guardedWalletSubmission} from './key-checkout.js';
import {CREATOR_ADDRESS,MAINNET_RPC} from './launch-config.js';
import {validateApprovalBundle} from './reward-approval.js';
const abi=parseAbi(['function rounds(uint256) view returns (uint256 funds,uint256 closeBlock,bool finalized,bytes32 evidenceHash)','function finalize(uint256,address[5],bytes32)','function paidPurchases() view returns (uint256)']);
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const amount=n=>formatUnits(BigInt(n),18)+' $KEY';
export function mountRewardApproval(root,{config,getWallet,policyDigest,enabled}){
 if(!root)return;
 root.hidden=true;
 root.innerHTML='<h3>Creator · Reward approval</h3><p>Review the independently checked round evidence. One wallet confirmation enables all winners to claim.</p><p id="rewardApproveStatus" role="status" aria-live="polite"></p><div id="rewardApproveInput" hidden><button id="rewardApproveReview" type="button" class="outline">Refresh ready round</button><details><summary>Advanced: manual evidence fallback</summary><label>Reviewed reward bundle (JSON)<input id="rewardApproveFile" type="file" accept=".json,application/json"></label></details></div><div id="rewardApprovePreview" hidden><p id="rewardApproveSummary"></p><ol id="rewardApproveWinners"></ol><p id="rewardApproveCarry"></p><p id="rewardApproveHash"></p><label><input id="rewardApproveConfirm" type="checkbox"> I reviewed the published evidence, ranking and amounts.</label><button id="rewardApproveSend" type="button" disabled>Approve Reward Distribution</button></div>';
 const el=id=>root.querySelector('#'+id),status=el('rewardApproveStatus'),input=el('rewardApproveInput'),file=el('rewardApproveFile'),review=el('rewardApproveReview'),preview=el('rewardApprovePreview'),confirm=el('rewardApproveConfirm'),send=el('rewardApproveSend');
 const ready=!!config&&enabled===true&&/^[0-9a-f]{64}$/.test(policyDigest||'');
 const client=ready?createPublicClient({chain:base,transport:http(MAINNET_RPC,{retryCount:1})}):null;
 let snapshot=null,busy=false,walletRevision=0;
 const lockKey=config?'islands:reward-finalize:8453:'+config.pool.toLowerCase()+':'+CREATOR_ADDRESS.toLowerCase():'';
 function reset(){snapshot=null;preview.hidden=true;confirm.checked=false;send.disabled=true;}
 function sync(){root.hidden=!same(getWallet().address,CREATOR_ADDRESS);if(root.hidden){reset();file.value='';}else if(!ready)status.textContent='Reward approval not enabled yet.';input.hidden=!ready;}
 document.addEventListener('islands-wallet-changed',()=>{walletRevision++;reset();file.value='';sync();if(ready&&!root.hidden&&!busy)void review.onclick?.();});
 sync();
 if(!ready)return;
 function lock(v){busy=v;review.disabled=v;file.disabled=v;confirm.disabled=v;send.disabled=v||!confirm.checked||!snapshot;}
 async function assertWallet(w,revision){const current=getWallet();if(revision!==walletRevision)throw Error('Wallet changed; review again.');if(!w.provider||!same(w.address,CREATOR_ADDRESS)||!same(current.address,w.address)||current.provider!==w.provider||BigInt(await w.provider.request({method:'eth_chainId'}))!==8453n||!same((await w.provider.request({method:'eth_accounts'}))?.[0],CREATOR_ADDRESS))throw Error('Connect the creator wallet on Base.');if(revision!==walletRevision)throw Error('Wallet changed; review again.');}
 async function pending(){const h=localStorage.getItem(lockKey);if(!h)return false;if(!/^0x[0-9a-f]{64}$/i.test(h))throw Error('Previous submission unresolved. Check wallet history.');const r=await client.getTransactionReceipt({hash:h});if(!same(r.from,CREATOR_ADDRESS)||!same(r.to,config.pool))throw Error('Previous receipt identity mismatch.');localStorage.removeItem(lockKey);return true;}
 async function assertLive(s){
  const code=await client.getBytecode({address:config.collection});if(!code||!same(keccak256(code),config.codeHash))throw Error('Collection identity mismatch.');
  await assertRewardBinding(client,config);
  const finalized=await client.getBlock({blockTag:'finalized'});if(typeof finalized.number!=='bigint'||finalized.number<s.close+256n)throw Error('Round not sufficiently finalized.');
  const b=await client.getBlock({blockNumber:s.close});if(!same(b.hash,s.blockHash))throw Error('Snapshot block mismatch.');
  const [funds,close,done]=await client.readContract({address:config.pool,abi,functionName:'rounds',args:[s.round]});
  if(done||funds!==s.funds||close!==s.close)throw Error('Round already approved or changed.');
 }
 file.onchange=reset;confirm.onchange=()=>{send.disabled=busy||!snapshot||!confirm.checked;};
 review.onclick=async()=>{
  if(busy)return;reset();lock(true);
  try{
   const w=getWallet(),revision=walletRevision;await assertWallet(w,revision);await pending();
   const selected=file.files?.[0];let bundle;
   if(selected){if(selected.size>3_000_000)throw Error('Evidence file too large.');bundle=JSON.parse(await selected.text());}
   else{
    status.textContent='Checking completed reward rounds…';
    const tip=await client.getBlock({blockTag:'finalized'});if(typeof tip.number!=='bigint')throw Error('Finalized block unavailable.');
    const read=(functionName,args=[])=>client.readContract({address:config.pool,abi,functionName,args,blockNumber:tip.number});
    const last=(await read('paidPurchases'))/100n;if(last>10000n)throw Error('Round scan limit exceeded.');
    let round=null;
    for(let i=1n;i<=last;i++){const [,close,done]=await read('rounds',[i]);if(!done){if(close>0n&&tip.number>=close+256n)round=i;break;}}
    if(round===null){status.textContent='No reward round ready for approval yet.';return;}
    status.textContent='Loading verified ranking for round '+round+'…';
    const response=await fetch('/api/reward-round?round='+round,{cache:'no-store',signal:AbortSignal.timeout(15000)});
    if(response.status===404){status.textContent='Round '+round+' is awaiting verified evidence. Refresh later.';return;}
    if(!response.ok)throw Error('Verified ranking unavailable.');
    bundle=await response.json();if(bundle?.evidence?.round!==String(round))throw Error('Wrong round returned.');
   }
   const s=validateApprovalBundle(bundle,config,policyDigest);await assertLive(s);await assertWallet(w,revision);
   snapshot={...s,w,revision};el('rewardApproveSummary').textContent='Round '+s.round+' · '+amount(s.funds)+' · Snapshot block '+s.close;
   const list=el('rewardApproveWinners');list.replaceChildren();for(const r of s.allocation){const li=root.ownerDocument.createElement('li');li.textContent=(r.winner===zeroAddress?'Unfilled place':r.winner)+' — '+amount(r.amountAtoms);list.append(li);}
   el('rewardApproveCarry').textContent='Carry forward: '+amount(s.carry);
   el('rewardApproveHash').textContent='Evidence hash: '+s.evidenceHash;preview.hidden=false;
   status.textContent='Reviewed bundle matches local ranking and live round. Check the published evidence before confirming.';
  }catch(e){status.textContent=e.shortMessage||e.message||'Review unavailable.';}finally{lock(false);}
 };
 send.onclick=async()=>{
  if(busy||!snapshot||!confirm.checked)return;const s=snapshot;reset();lock(true);
  try{
   await assertWallet(s.w,s.revision);if(await pending())throw Error('Previous approval confirmed; review again.');
   await assertLive(s);
   const {request}=await client.simulateContract({address:config.pool,abi,functionName:'finalize',args:[s.round,s.winners,s.evidenceHash],account:s.w.address});
   await assertWallet(s.w,s.revision);
   const wallet=createWalletClient({account:s.w.address,chain:base,transport:custom(s.w.provider)});
   status.textContent='Confirm round '+s.round+' once in your wallet. Gas only; no KEY approval.';
   const hash=await guardedWalletSubmission({storage:localStorage,key:lockKey,send:()=>{if(s.revision!==walletRevision)throw Error('Wallet changed; review again.');return wallet.writeContract(request);}});
   status.textContent='Submitted: '+hash;
   const receipt=await client.waitForTransactionReceipt({hash,timeout:60000});
   if(!same(receipt.from,CREATOR_ADDRESS)||!same(receipt.to,config.pool))throw Error('Receipt identity mismatch.');
   localStorage.removeItem(lockKey);
   if(receipt.status!=='success')throw Error('Approval reverted.');
   const [, ,finalized,evidenceHash]=await client.readContract({address:config.pool,abi,functionName:'rounds',args:[s.round]});
   if(!finalized||!same(evidenceHash,s.evidenceHash))throw Error('Round confirmation could not be verified.');
   status.textContent='Round '+s.round+' approved. Winners can now claim their rewards. Transaction: '+hash;
  }catch(e){status.textContent=(e.shortMessage||e.message||'Approval not confirmed.')+' Check wallet before retrying.';}finally{lock(false);}
 };
 if(!root.hidden)void review.onclick();
}
