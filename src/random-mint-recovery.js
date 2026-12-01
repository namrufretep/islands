import {createPublicClient,createWalletClient,http,custom,parseAbi,parseAbiItem,isAddress,isHex,size,formatUnits,keccak256} from 'viem';
import {base} from 'viem/chains';
import {CREATOR_ADDRESS,KEY_ADDRESS,MAINNET_RPC} from './launch-config.js';

const abi=parseAbi([
 'function CREATOR() view returns (address)',
 'function entropy() view returns (address)',
 'function entropyProvider() view returns (address)',
 'function KEY() view returns (address)',
 'function pendingDrawForPayer(address) view returns (uint256)',
 'function nextDraw() view returns (uint256)',
 'function randomRefunds(address) view returns (uint256)',
 'function getDraw(uint256) view returns ((uint256 id,uint64 sequence,uint64 expiresAt,address payer,address recipient,bytes32 region,uint256 price,uint256 word,bool ready))',
 'function randomClaims(uint256) view returns (uint256 tokenId,address payer,address recipient,uint256 price)',
 'function entropyRequestStatus(uint256) view returns (uint8)',
 'function allocateRandomMint() returns (uint256)',
 'function expireRandomMint()',
 'function withdrawRandomRefund()',
 'function recoverRandomMint(uint256,bytes32,bytes32)',
 'function claimRandomMint(uint256,address)'
]);
const pythAbi=parseAbi([
 'function getRequestV2(address,uint64) view returns ((address provider,uint64 sequenceNumber,uint32 numHashes,bytes32 commitment,uint64 blockNumber,address requester,bool useBlockhash,uint8 callbackStatus,uint16 gasLimit10k))',
 'function getProviderInfoV2(address) view returns ((uint128 feeInWei,uint128 accruedFeesInWei,bytes32 originalCommitment,uint64 originalCommitmentSequenceNumber,bytes commitmentMetadata,bytes uri,uint64 endSequenceNumber,uint64 sequenceNumber,bytes32 currentCommitment,uint64 currentCommitmentSequenceNumber,address feeManager,uint32 maxNumHashes,uint32 defaultGasLimit))'
]);
const requestedEvent=parseAbiItem('event Requested(address indexed provider,address indexed caller,uint64 indexed sequenceNumber,bytes32 userContribution,uint32 gasLimit,bytes extraArgs)');
const ZERO='0x0000000000000000000000000000000000000000';
const same=(a,b)=>a?.toLowerCase()===b?.toLowerCase();
export function parseDrawId(value){
 const raw=String(value).trim();if(!/^[1-9][0-9]{0,77}$/.test(raw))throw Error('Enter a positive request ID.');
 const id=BigInt(raw);if(id>=2n**256n)throw Error('Request ID is too large.');return id;
}
// A later value of the SAME Pyth hash chain deterministically yields the earlier value.
export function deriveProviderContribution(laterValue,laterSequence,targetSequence,chainStart){
 if(!isHex(laterValue)||size(laterValue)!==32||typeof laterSequence!=='bigint'||typeof targetSequence!=='bigint'||typeof chainStart!=='bigint'||chainStart>targetSequence||laterSequence<targetSequence||laterSequence-targetSequence>10000n)throw Error('No bounded same-chain recovery proof is available.');
 let result=laterValue;for(let i=targetSequence;i<laterSequence;i++)result=keccak256(result);return result;
}
export function recoveryState({draw,claim,account,id,head,status,now,refund}){
 const own=draw?.id===id&&same(draw.payer,account);
 const ownClaim=claim?.[0]>0n&&same(claim[1],account);
 return {own,ownClaim,canAllocate:own&&draw.ready&&id===head,canExpire:own&&!draw.ready&&id===head&&now>=draw.expiresAt&&status===1,canRecover:own&&!draw.ready&&(status===1||status===3),canWithdraw:refund>0n,failed:own&&!draw.ready&&status===3};
}
const keyAmount=n=>formatUnits(n,18)+' $KEY';
export function mountRandomMintRecovery(root,getWallet,collectionAddress){
 if(!root)return;
 root.innerHTML='<h2>My Mint Requests</h2><p>Track Discovery and Expedition requests, recover the original random result or withdraw an eligible KEY refund. The oracle fee and gas are not refundable.</p><label for="recoveryDraw">Request ID (optional for an active draw)</label><input id="recoveryDraw" type="text" inputmode="numeric" autocomplete="off" placeholder="Active request"><button type="button" class="outline" id="recoveryRefresh">Check my requests</button><p id="recoveryStatus" role="status" aria-live="polite"></p><div id="recoveryActions" hidden><button type="button" class="outline" id="recoveryAllocate" hidden>Allocate original result</button><button type="button" class="outline" id="recoveryClaim" hidden>Claim island</button><button type="button" class="outline" id="recoveryRedirect" hidden>Claim to another wallet</button><label id="recoveryRecipientLabel" hidden>Alternative recipient<input id="recoveryRecipient" autocomplete="off" placeholder="0x…"></label><button type="button" class="outline" id="recoveryExpire" hidden>Mark timed-out request refundable</button><button type="button" class="outline" id="recoveryWithdraw" hidden>Withdraw KEY refund</button><details id="recoveryProof" hidden><summary>Recover original Pyth request</summary><p>Use the original user and provider contributions for this sequence. Never start a new draw to recover an old one.</p><a href="https://entropy-explorer.pyth.network/" target="_blank" rel="noopener noreferrer">Open Pyth Entropy Explorer</a><button type="button" class="outline" id="recoveryFindProof">Find original proof on Base</button><p>Uses published values from the same provider hash chain, if available. Otherwise enter the original proof manually.</p><label>User contribution<input id="recoveryUser" autocomplete="off" placeholder="0x…"></label><label>Provider contribution<input id="recoveryProvider" autocomplete="off" placeholder="0x…"></label><button type="button" class="outline" id="recoveryRetry">Retry same request</button></details></div>';
 const el=id=>root.querySelector('#'+id),status=el('recoveryStatus'),actions=el('recoveryActions'),refresh=el('recoveryRefresh');
 if(!collectionAddress||!isAddress(collectionAddress)||same(collectionAddress,ZERO)){status.textContent='Recovery is prepared but not active: the verified Base collection address is not configured.';refresh.disabled=true;return;}
 const client=createPublicClient({chain:base,transport:http(MAINNET_RPC)});
 const read=(functionName,args=[])=>client.readContract({address:collectionAddress,abi,functionName,args});
 let snapshot=null,busy=false;
 const buttons={allocateRandomMint:el('recoveryAllocate'),claimRandomMint:el('recoveryClaim'),expireRandomMint:el('recoveryExpire'),withdrawRandomRefund:el('recoveryWithdraw'),recoverRandomMint:el('recoveryRetry')};
 const redirect=el('recoveryRedirect'),recipient=el('recoveryRecipient'),recipientLabel=el('recoveryRecipientLabel');
 function clear(){snapshot=null;actions.hidden=true;recipientLabel.hidden=true;}
 async function check(){
  if(busy)return;clear();busy=true;refresh.disabled=true;
  const w=getWallet(),account=w.address;
  try{
   if(!w.provider||!isAddress(account))throw Error('Connect your wallet first.');
   const [creator,key]=await Promise.all([read('CREATOR'),read('KEY')]);
   if(!same(creator,CREATOR_ADDRESS)||!same(key,KEY_ADDRESS))throw Error('Configured collection identity mismatch.');
   const [pending,refund,head,block]=await Promise.all([read('pendingDrawForPayer',[account]),read('randomRefunds',[account]),read('nextDraw'),client.getBlock()]);
   const input=el('recoveryDraw').value.trim(),id=input?parseDrawId(input):pending;
   const [draw,claim]=id>0n?await Promise.all([read('getDraw',[id]),read('randomClaims',[id])]):[null,null];
   let oracleStatus=null;
   if(draw?.id===id&&draw?.id>0n&&!draw.ready&&same(draw.payer,account)){try{oracleStatus=Number(await read('entropyRequestStatus',[id]));}catch{/* fail closed */}}
   if(!same(account,getWallet().address)||w.provider!==getWallet().provider)throw Error('Wallet changed; refresh again.');
   const s=recoveryState({draw,claim,account,id,head,status:oracleStatus,now:block.timestamp,refund});
   snapshot={account,provider:w.provider,id,s,sequence:draw?.sequence};
   if(id>0n)el('recoveryDraw').value=String(id);
   status.textContent=(s.own?(draw.ready?'Original result received. ':'Request #'+id+' · Pyth sequence '+draw.sequence+' · '+keyAmount(draw.price)+' reserved. '+(s.failed?'Callback failed; recover the same request, even after timeout. ':oracleStatus===null?'Oracle status unavailable; refunds disabled. ':'Awaiting randomness. ')+'Timeout: '+new Date(Number(draw.expiresAt)*1000).toLocaleString()+'. ')+(id!==head?'Waiting for earlier requests. ':''):s.ownClaim?'Island token #'+claim[0]+' allocated. Claim your NFT. ':'No active request or claim found for this wallet. ')+(refund>0n?'Refund available: '+keyAmount(refund)+'.':'');
   buttons.allocateRandomMint.hidden=!s.canAllocate;buttons.claimRandomMint.hidden=!s.ownClaim;redirect.hidden=!s.ownClaim;buttons.expireRandomMint.hidden=!s.canExpire;buttons.withdrawRandomRefund.hidden=!s.canWithdraw;el('recoveryProof').hidden=!s.canRecover;actions.hidden=false;
  }catch(e){status.textContent=e.shortMessage||e.message||'Unable to check requests.';}
  finally{busy=false;refresh.disabled=false;}
 }
 async function send(name,args,allowed){
  if(busy||!snapshot?.s[allowed])return;const snap=snapshot,w=getWallet();
  if(!same(w.address,snap.account)||w.provider!==snap.provider){clear();status.textContent='Wallet changed; check requests again.';return;}
  busy=true;refresh.disabled=true;actions.hidden=true;
  try{
   const chainId=await w.provider.request({method:'eth_chainId'});
   if(BigInt(chainId)!==8453n)throw Error('Switch your wallet to Base mainnet.');
   const accounts=await w.provider.request({method:'eth_accounts'});
   if(!same(accounts[0],snap.account))throw Error('Wallet account changed.');
   const {request}=await client.simulateContract({address:collectionAddress,abi,functionName:name,args,account:snap.account});
   if(!same(getWallet().address,snap.account)||getWallet().provider!==snap.provider)throw Error('Wallet changed.');
   const wallet=createWalletClient({account:snap.account,chain:base,transport:custom(w.provider)});
   const hash=await wallet.writeContract(request);
   status.textContent='Transaction submitted: '+hash+'. Waiting for confirmation.';
   const receipt=await client.waitForTransactionReceipt({hash,timeout:60000});
   if(receipt.status!=='success')throw Error('Transaction reverted.');
   status.textContent='Confirmed. Check requests again.';
  }catch(e){status.textContent=(e.shortMessage||e.message||'Transaction not confirmed.')+' Check the current onchain status before retrying.';}
  finally{busy=false;refresh.disabled=false;snapshot=null;}
 }
 el('recoveryFindProof').onclick=async()=>{
  if(busy||!snapshot?.s.canRecover)return;
  const snap=snapshot;busy=true;refresh.disabled=true;el('recoveryFindProof').disabled=true;
  try{
   const [source,provider]=await Promise.all([read('entropy'),read('entropyProvider')]);
   const pythRead=(functionName,args)=>client.readContract({address:source,abi:pythAbi,functionName,args});
   const [req,info]=await Promise.all([pythRead('getRequestV2',[provider,snap.sequence]),pythRead('getProviderInfoV2',[provider])]);
   if(!same(req.requester,collectionAddress)||!same(req.provider,provider)||req.sequenceNumber!==snap.sequence)throw Error('Original request mismatch.');
   const contribution=deriveProviderContribution(info.currentCommitment,info.currentCommitmentSequenceNumber,snap.sequence,info.originalCommitmentSequenceNumber);
   const logs=await client.getLogs({address:source,event:requestedEvent,args:{provider,caller:collectionAddress,sequenceNumber:snap.sequence},fromBlock:req.blockNumber,toBlock:req.blockNumber,strict:true});
   if(logs.length!==1||!logs[0].args.userContribution)throw Error('Original request event unavailable.');
   const user=logs[0].args.userContribution;
   await client.simulateContract({address:collectionAddress,abi,functionName:'recoverRandomMint',args:[snap.id,user,contribution],account:snap.account});
   if(snapshot!==snap||!same(snap.account,getWallet().address))throw Error('Wallet or request changed.');
   el('recoveryUser').value=user;el('recoveryProvider').value=contribution;
   status.textContent='Original proof found and transaction simulation succeeded. Select Retry same request to confirm in your wallet.';
  }catch(e){status.textContent='Automatic proof unavailable: '+(e.shortMessage||e.message||'provider contribution not published')+'. Use the original proof in Pyth Entropy Explorer or check again later.';}
  finally{busy=false;refresh.disabled=false;el('recoveryFindProof').disabled=false;}
 };
 refresh.onclick=check;
 el('recoveryDraw').oninput=clear;
 buttons.allocateRandomMint.onclick=()=>send('allocateRandomMint',[],'canAllocate');
 buttons.claimRandomMint.onclick=()=>send('claimRandomMint',[snapshot.id,ZERO],'ownClaim');
 redirect.onclick=()=>{if(recipientLabel.hidden){recipientLabel.hidden=false;return;}if(!isAddress(recipient.value)||same(recipient.value,ZERO)){status.textContent='Enter a valid recipient address.';return;}void send('claimRandomMint',[snapshot.id,recipient.value],'ownClaim');};
 buttons.expireRandomMint.onclick=()=>send('expireRandomMint',[],'canExpire');
 buttons.withdrawRandomRefund.onclick=()=>send('withdrawRandomRefund',[],'canWithdraw');
 buttons.recoverRandomMint.onclick=()=>{const values=[el('recoveryUser').value.trim(),el('recoveryProvider').value.trim()];if(values.some(v=>!isHex(v)||size(v)!==32)){status.textContent='Both original contributions must be 32-byte hex values.';return;}void send('recoverRandomMint',[snapshot.id,...values],'canRecover');};
}
