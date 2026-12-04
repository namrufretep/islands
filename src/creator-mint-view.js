import {createPublicClient,http,formatUnits} from 'viem';
import {base} from 'viem/chains';
import {MAINNET_RPC} from './launch-config.js';
import {creatorMintAllowed,reviewCreatorMint,executeCreatorMint} from './creator-mint.js';
export function mountCreatorMint({root,config,getWallet,getSelection}){
 if(!root||!config)return;
 const client=createPublicClient({chain:base,transport:http(MAINNET_RPC,{retryCount:1})});
 root.innerHTML='<h3>Creator Mint</h3><p>Owner-only direct issuance to your own collection. Gas only. No paid purchase or collector reward contribution. Choose Destination and an island above. Pending random draws must settle first.</p><button type="button" class="outline" data-review>Review creator mint</button><button type="button" class="primary" data-send hidden>Confirm creator mint in wallet</button><p role="status" aria-live="polite"></p><a data-tx hidden target="_blank" rel="noopener noreferrer">View Base transaction</a>';
 const review=root.querySelector('[data-review]'),send=root.querySelector('[data-send]'),status=root.querySelector('[role=status]'),link=root.querySelector('[data-tx]');
 let checked=null,busy=false,sequence=0;
 const getEdition=()=>{const s=getSelection();return s.mode==='direct'?s.editionId:'';};
 const refresh=()=>{sequence++;checked=null;send.hidden=true;root.hidden=!creatorMintAllowed(config,getWallet().address);review.disabled=busy||!getEdition();status.textContent=getEdition()?'Review this edition before signing.':'Choose Destination and an island first.';};
 document.addEventListener('islands-wallet-changed',refresh);
 document.addEventListener('islands-mint-selection-changed',refresh);
 review.onclick=async()=>{
  if(busy||!getEdition())return;checked=null;send.hidden=true;busy=true;review.disabled=true;
  const wallet=getWallet(),edition=getEdition(),ticket=++sequence;
  status.textContent='Checking owner, edition and gas on Base…';
  try{const p=await reviewCreatorMint(client,config,wallet.address,edition);
   if(ticket!==sequence||getEdition()!==edition||getWallet().provider!==wallet.provider||getWallet().address!==wallet.address)throw Error('Selection or wallet changed');
   checked={p,wallet};status.textContent='Edition #'+edition+' · 0 KEY · estimated execution gas '+formatUnits(p.estimatedGasCost,18)+' ETH (L1 fees extra). Not counted as a paid mint.';send.hidden=false;
  }catch(e){if(ticket===sequence)status.textContent=e.shortMessage||e.message;}
  finally{busy=false;review.disabled=!getEdition();}
 };
 send.onclick=async()=>{
  if(busy||!checked)return;const {p,wallet}=checked;checked=null;send.hidden=true;busy=true;review.disabled=true;
  try{const result=await executeCreatorMint({client,config,wallet,getWallet,reviewed:p,getEdition,storage:localStorage,locks:navigator.locks,onStatus:t=>status.textContent=t,onHash:h=>{link.href='https://basescan.org/tx/'+h;link.hidden=false;}});
   status.textContent='Creator Mint confirmed · NFT #'+result.tokenId+' · no paid purchase counted.';
  }catch(e){status.textContent=(e.shortMessage||e.message)+' Check wallet and transaction history before retrying.';}
  finally{busy=false;review.disabled=!getEdition();}
 };
 refresh();
}
