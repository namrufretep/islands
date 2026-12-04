import {ensureBase} from './base-network.js';
import {createPublicClient,createWalletClient,http,custom,parseAbi,isAddress,isHex,size,keccak256,stringToHex,formatUnits,verifyTypedData,decodeEventLog,zeroAddress} from 'viem';
import {base} from 'viem/chains';
import {CREATOR_ADDRESS,KEY_ADDRESS,MAINNET_RPC,MODE_KEY_PRICES,canonicalTokenId,modePriceForStake,stakingQuoteTypedData,randomStakingQuoteTypedData} from './launch-config.js';

const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const hash32=v=>typeof v==='string'&&isHex(v)&&size(v)===32;
const validAddress=v=>typeof v==='string'&&isAddress(v)&&!same(v,zeroAddress);
const uint=v=>{if(typeof v!=='string'||!/^\d{1,78}$/.test(v)||BigInt(v)>=2n**256n)throw Error('Invalid quote integer');return BigInt(v);};
const ZERO32='0x'+'00'.repeat(32);
const keyAbi=parseAbi(['function decimals() view returns (uint8)','function balanceOf(address) view returns (uint256)','function allowance(address,address) view returns (uint256)','function approve(address,uint256) returns (bool)']);
export const mintAbi=parseAbi([
 'function CREATOR() view returns (address)','function KEY() view returns (address)','function MINT_PROCEEDS_RECIPIENT() view returns (address)',
 'function rewardPool() view returns (address)','function keyMintEnabled() view returns (bool)','function randomMintEnabled() view returns (bool)',
 'function discountVerifier() view returns (address)','function verifierVersion() view returns (uint256)','function quoteNonces(address) view returns (uint256)',
 'function mintOffers(uint256) view returns (uint256 price,string metadataURI)','function availableInPool(bytes32) view returns (uint256)',
 'function entropyFee() view returns (uint256)','function pendingDrawForPayer(address) view returns (uint256)',
 'function mintWithKey(uint256,uint256,bytes32,address)',
 'function mintWithStakingQuote((address payer,address recipient,uint256 tokenId,uint256 basePrice,uint256 stakedKeys,uint256 stakeBlock,uint256 issuedAt,uint256 deadline,uint256 nonce,uint256 verifierVersion,bytes32 metadataHash),bytes,uint256)',
 'function requestRandomMint(bytes32,address,uint256) payable returns (uint256)',
 'function requestRandomMintWithQuote((address payer,address recipient,bytes32 region,uint256 basePrice,uint256 stakedKeys,uint256 stakeBlock,uint256 issuedAt,uint256 deadline,uint256 nonce,uint256 verifierVersion),bytes,uint256) payable returns (uint256)',
 'event RandomMintRequested(uint256 indexed drawId,uint64 indexed sequence,address indexed payer,bytes32 region,uint256 price)',
 'event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)'
]);
const rewardAbi=parseAbi(['function collection() view returns (address)','function creator() view returns (address)','function key() view returns (address)','function rankingVerifier() view returns (address)','function ROUND_SIZE() view returns (uint256)','function contribution(uint256) pure returns (uint256)']);
export async function assertRewardBinding(client,config,{blockNumber}={}){
 const read=(address,abi,functionName,args=[])=>client.readContract({address,abi,functionName,args,...(blockNumber===undefined?{}:{blockNumber})});
 const [pool,code]=await Promise.all([read(config.collection,mintAbi,'rewardPool'),client.getBytecode({address:config.pool,...(blockNumber===undefined?{}:{blockNumber})})]);
 if(!same(pool,config.pool)||!code||!same(keccak256(code),config.poolCodeHash))throw Error('Reward pool identity mismatch.');
 const [collection,creator,key,verifier,size,contribution]=await Promise.all([
  read(pool,rewardAbi,'collection'),read(pool,rewardAbi,'creator'),read(pool,rewardAbi,'key'),
  read(pool,rewardAbi,'rankingVerifier'),read(pool,rewardAbi,'ROUND_SIZE'),read(pool,rewardAbi,'contribution',[100n])
 ]);
 if(!same(collection,config.collection)||!same(creator,CREATOR_ADDRESS)||!same(key,KEY_ADDRESS)||!same(verifier,config.rankingVerifier)||size!==100n||contribution!==15n)throw Error('Reward configuration mismatch.');
}
export function checkoutConfig(env){
 if(env.VITE_ISLANDS_KEY_CHECKOUT_ENABLED!=='true')return null;
 const collection=env.VITE_ISLANDS_COLLECTION_ADDRESS,codeHash=env.VITE_ISLANDS_COLLECTION_CODE_HASH;
 const pool=env.VITE_ISLANDS_REWARD_POOL_ADDRESS,poolCodeHash=env.VITE_ISLANDS_REWARD_POOL_CODE_HASH,rankingVerifier=env.VITE_ISLANDS_RANKING_VERIFIER;
 if(!validAddress(collection)||!hash32(codeHash)||!validAddress(pool)||same(pool,collection)||!hash32(poolCodeHash)||!validAddress(rankingVerifier)||!same(rankingVerifier,CREATOR_ADDRESS)||same(rankingVerifier,collection)||same(rankingVerifier,pool))return null;
 return {collection,codeHash,pool,poolCodeHash,rankingVerifier};
}
export function normalizeSelection({mode,editionId,regionLabel}){
 if(!Object.hasOwn(MODE_KEY_PRICES,mode))throw Error('Unknown mint mode');
 if(mode==='direct')return {mode,editionId,tokenId:BigInt(canonicalTokenId(editionId))};
 if(mode==='blind')return {mode,region:ZERO32};
 if(typeof regionLabel!=='string'||!regionLabel.trim()||regionLabel.length>100)throw Error('Choose a region');
 return {mode,region:keccak256(stringToHex(regionLabel)),regionLabel};
}
// Keep an unknown submission locked until the owner reconciles wallet activity.
export async function guardedWalletSubmission({storage,key,send,onHash=()=>{}}){
 if(storage.getItem(key))throw Error('Previous transaction unresolved. Check wallet activity.');
 storage.setItem(key,'submission-pending');
 let hash;
 try{hash=await send();}
 catch(e){if(Number(e?.code)===4001||Number(e?.cause?.code)===4001||e?.name==='UserRejectedRequestError'||e?.cause?.name==='UserRejectedRequestError')storage.removeItem(key);throw e;}
 if(!hash32(hash))throw Error('Unknown transaction result. Check wallet before retrying.');
 onHash(hash);storage.setItem(key,hash);return hash;
}
export function allowanceAction(allowance,price){
 if(allowance===price)return 'mint';
 if(allowance===0n)return 'approve';
 return 'reset';
}
export async function validateSignedQuote(payload,{selection,collection,account,verifier,version,nonce,blockNumber,now,metadataHash}){
 if(payload?.mode!==selection.mode||payload.chainId!==8453||!same(payload.verifyingContract,collection)||!validAddress(verifier)||!isHex(payload.signature)||size(payload.signature)!==65)throw Error('Invalid signed quote');
 const q=payload.quote;
 if(!same(q?.payer,account)||!same(q.recipient,account))throw Error('Quote wallet mismatch');
 const common={payer:account,recipient:account,basePrice:uint(q.basePrice),stakedKeys:uint(q.stakedKeys),stakeBlock:uint(q.stakeBlock),issuedAt:uint(q.issuedAt),deadline:uint(q.deadline),nonce:uint(q.nonce),verifierVersion:uint(q.verifierVersion)};
 if(common.basePrice!==MODE_KEY_PRICES[selection.mode]||common.nonce!==nonce||common.verifierVersion!==version||common.issuedAt>now||common.deadline<=now+5n||common.deadline-common.issuedAt>600n||common.stakeBlock>blockNumber||common.stakeBlock===0n||blockNumber-common.stakeBlock>300n)throw Error('Stale or changed quote');
 let message,typed;
 if(selection.mode==='direct'){
  if(uint(q.tokenId)!==selection.tokenId||!same(q.metadataHash,metadataHash))throw Error('Quote edition mismatch');
  message={...common,tokenId:selection.tokenId,metadataHash};typed=stakingQuoteTypedData(collection,message);
 }else{
  if(!same(q.region,selection.region))throw Error('Quote region mismatch');
  message={...common,region:selection.region};typed=randomStakingQuoteTypedData(collection,message);
 }
 const price=modePriceForStake(selection.mode,common.stakedKeys);
 if(uint(payload.price)!==price||!await verifyTypedData({...typed,address:verifier,signature:payload.signature}))throw Error('Invalid quote signature or price');
 return {message,signature:payload.signature,price,stakedKeys:common.stakedKeys,deadline:common.deadline};
}
const keyLabel=n=>formatUnits(n,18)+' $KEY';
const ethLabel=n=>formatUnits(n,18)+' ETH';
export function mountKeyCheckout({button,getWallet,getSelection,config,onConnect,onDraw}){
 if(!button||!config)return;
 const client=createPublicClient({chain:base,transport:http(MAINNET_RPC,{retryCount:1})});
 const dialog=document.createElement('dialog');
 dialog.className='owner-tip-dialog';
 dialog.innerHTML='<h2>Review KEY mint</h2><p id="checkoutSelection"></p><p id="checkoutSummary" aria-live="polite"></p><p>Verified Creator + Club staking discount. 15% of each completed mint goes to the verified collector reward pool; 85% goes to the creator. Network gas is separate. A random mint also pays the current Pyth fee. No unlimited approval.</p><label><input id="checkoutFullPrice" type="checkbox"> Use full price instead of a staking quote</label><p id="checkoutMessage" role="status" aria-live="polite"></p><p><a id="checkoutTx" hidden target="_blank" rel="noopener noreferrer">View transaction on BaseScan</a></p><div class="tip-dialog-buttons"><button id="checkoutReview" type="button">Refresh quote</button><button id="checkoutApprove" type="button" hidden>Approve exact KEY amount</button><button id="checkoutReset" type="button" hidden>Reset previous allowance</button><button id="checkoutSend" type="button" hidden>Confirm mint in wallet</button><button id="checkoutClose" type="button">Close</button></div>';
 document.body.append(dialog);
 const el=id=>dialog.querySelector('#'+id),msg=el('checkoutMessage'),summary=el('checkoutSummary'),review=el('checkoutReview'),approve=el('checkoutApprove'),reset=el('checkoutReset'),send=el('checkoutSend'),full=el('checkoutFullPrice'),close=el('checkoutClose'),txLink=el('checkoutTx');
 const collection=config.collection;
 const read=(functionName,args=[])=>client.readContract({address:collection,abi:mintAbi,functionName,args});
 const keyRead=(functionName,args=[])=>client.readContract({address:KEY_ADDRESS,abi:keyAbi,functionName,args});
 let snapshot=null,selection=null,busy=false,pending=null;
 const txKey=account=>'islands:checkout-pending:8453:'+collection.toLowerCase()+':'+account.toLowerCase();
 function clear(){snapshot=null;approve.hidden=reset.hidden=send.hidden=true;summary.textContent='';}
 function lock(value){busy=value;for(const e of [review,approve,reset,send,full,close])e.disabled=value;}
 function showHash(hash){txLink.href='https://basescan.org/tx/'+hash;txLink.hidden=false;}
 async function assertWallet(w){
  if(!validAddress(w.address)||!w.provider||!same(w.address,getWallet().address)||w.provider!==getWallet().provider)throw Error('Connect the original wallet again.');
  if(BigInt(await w.provider.request({method:'eth_chainId'}))!==8453n)throw Error('Switch your wallet to Base mainnet.');
  const accounts=await w.provider.request({method:'eth_accounts'});
  if(!same(accounts?.[0],w.address))throw Error('Wallet account changed.');
 }
 async function assertCollection(){
  const [code,creator,key,payout,enabled,decimals]=await Promise.all([client.getBytecode({address:collection}),read('CREATOR'),read('KEY'),read('MINT_PROCEEDS_RECIPIENT'),read('keyMintEnabled'),keyRead('decimals')]);
  if(!code||!same(keccak256(code),config.codeHash)||!same(creator,CREATOR_ADDRESS)||!same(payout,CREATOR_ADDRESS)||!same(key,KEY_ADDRESS)||decimals!==18||enabled!==true)throw Error('Verified KEY mint is not open.');
  await assertRewardBinding(client,config);
 }
 async function resolvePending(w){
  let stored;try{stored=localStorage.getItem(txKey(w.address));}catch{throw Error('Transaction history storage unavailable. Checkout disabled for safety.');}
  const hash=pending?.hash||stored;if(!hash)return false;
  if(!hash32(hash))throw Error('Unresolved transaction record. Check your wallet.');
  showHash(hash);
  let receipt;try{receipt=await client.getTransactionReceipt({hash});}catch{throw Error('Previous transaction not yet confirmed. Check BaseScan before retrying.');}
  if(!same(receipt.from,w.address))throw Error('Previous transaction wallet mismatch.');
  localStorage.removeItem(txKey(w.address));pending=null;
  msg.textContent=receipt.status==='success'?'Previous transaction confirmed. Review a new quote before continuing.':'Previous transaction reverted. Review a new quote before continuing.';
  return true;
 }
 async function prepare(){
  if(busy)return;clear();lock(true);msg.textContent='Checking Base and your wallet…';
  try{
   const w=getWallet();if(!validAddress(w.address)||!w.provider)throw Error('Connect your wallet first.');await ensureBase(args=>w.provider.request(args),message=>{msg.textContent=message;});await assertWallet(w);await assertCollection();
   await resolvePending(w);
   const block=await client.getBlock();
   let metadataHash,fee=0n;
   if(selection.mode==='direct'){
    const [price,uri]=await read('mintOffers',[selection.tokenId]);
    if(price!==MODE_KEY_PRICES.direct||uri!=='https://islands-kappa.vercel.app/nft/'+selection.editionId+'.json')throw Error('This edition is not available.');
    metadataHash=keccak256(stringToHex(uri));
   }else{
    const [active,count,existing,oracleFee]=await Promise.all([read('randomMintEnabled'),read('availableInPool',[selection.region]),read('pendingDrawForPayer',[w.address]),read('entropyFee')]);
    if(!active||count===0n||existing!==0n)throw Error('Random mint unavailable or another request is pending.');
    fee=oracleFee;
   }
   let signed=null,price=MODE_KEY_PRICES[selection.mode];
   if(!full.checked){
    const body={action:'quote',payer:w.address,recipient:w.address,mode:selection.mode,...(selection.mode==='direct'?{tokenId:String(selection.tokenId)}:{region:selection.region})};
    const response=await fetch('/api/staking-quote',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(60000)});
    if(!response.ok)throw Error('Verified staking quote unavailable. Retry or explicitly select full price.');
    const payload=await response.json();
    const [verifier,version,nonce,freshBlock]=await Promise.all([read('discountVerifier'),read('verifierVersion'),read('quoteNonces',[w.address]),client.getBlock()]);
    signed=await validateSignedQuote(payload,{selection,collection,account:w.address,verifier,version,nonce,blockNumber:freshBlock.number,now:freshBlock.timestamp,metadataHash});price=signed.price;
   }
   const [balance,allowance,eth]=await Promise.all([keyRead('balanceOf',[w.address]),keyRead('allowance',[w.address,collection]),client.getBalance({address:w.address})]);
   await assertWallet(w);
   if(balance<price)throw Error('Insufficient KEY balance: '+keyLabel(balance));
   if(eth<=fee)throw Error('Insufficient ETH for oracle fee and network gas.');
   const action=allowanceAction(allowance,price);
   snapshot={w,selection,price,fee,signed,metadataHash,action,allowance,full:full.checked,reviewedAt:Date.now()};
   summary.textContent=(signed?String(signed.stakedKeys)+' verified staked BaseFriend Keys · ':'Full price · ')+keyLabel(price)+(selection.mode==='direct'?'':' + '+ethLabel(fee)+' Pyth fee')+' + network gas. Wallet: '+w.address+'. Collection: '+collection+'.';
   approve.hidden=action!=='approve';reset.hidden=action!=='reset';send.hidden=action!=='mint';
   msg.textContent=action==='reset'?'A previous nonmatching allowance exists. Reset it before approving exactly this price.':action==='approve'?'Review the exact approval amount. This does not mint or pay for the NFT.':'Review and confirm the mint. No transaction is sent until you approve it in your wallet.';
  }catch(e){clear();msg.textContent=e.shortMessage||e.message||'Checkout unavailable.';}
  finally{lock(false);}
 }
 async function execute(kind){
  if(busy||!snapshot)return;
  const s=snapshot;clear();lock(true);
  try{
   await assertWallet(s.w);await assertCollection();
   if(await resolvePending(s.w))throw Error('Previous transaction confirmed. Refresh the quote.');
   if(s.full!==full.checked||Date.now()-s.reviewedAt>90000)throw Error('Review a fresh quote.');
   const [allowance,balance,block]=await Promise.all([keyRead('allowance',[s.w.address,collection]),keyRead('balanceOf',[s.w.address]),client.getBlock()]);
   if(allowance!==s.allowance||balance<s.price)throw Error('Allowance or balance changed. Refresh quote.');
   if(s.signed&&s.signed.deadline<=block.timestamp+5n)throw Error('Quote expired. Refresh quote.');
   const wallet=createWalletClient({account:s.w.address,chain:base,transport:custom(s.w.provider)});
   let target,abi,functionName,args,value=0n;
   if(kind==='approve'||kind==='reset'){
    if(kind!==s.action)throw Error('Allowance state changed.');
    target=KEY_ADDRESS;abi=keyAbi;functionName='approve';args=[collection,kind==='reset'?0n:s.price];
   }else{
    if(s.action!=='mint'||allowance!==s.price)throw Error('Approve the exact amount first.');
    target=collection;abi=mintAbi;
    if(s.selection.mode==='direct'){
     functionName=s.signed?'mintWithStakingQuote':'mintWithKey';
     args=s.signed?[s.signed.message,s.signed.signature,s.price]:[s.selection.tokenId,s.price,s.metadataHash,s.w.address];
    }else{
     if(await read('entropyFee')!==s.fee)throw Error('Pyth fee changed. Review a fresh quote.');
     value=s.fee;functionName=s.signed?'requestRandomMintWithQuote':'requestRandomMint';
     args=s.signed?[s.signed.message,s.signed.signature,s.price]:[s.selection.region,s.w.address,s.price];
    }
   }
   const simulation=await client.simulateContract({address:target,abi,functionName,args,account:s.w.address,...(value>0n?{value}:{})});
   if(kind!=='mint'&&simulation.result!==true)throw Error('Token approval simulation failed.');
   const gas=await client.estimateContractGas({address:target,abi,functionName,args,account:s.w.address,...(value>0n?{value}:{})});
   const gasPrice=await client.getGasPrice(),eth=await client.getBalance({address:s.w.address});
   if(eth<value+gas*gasPrice)throw Error('Insufficient ETH for estimated gas and Pyth fee. L1 data fees may be additional.');
   await assertWallet(s.w);
   msg.textContent='Confirm in your wallet. Estimated execution gas: '+ethLabel(gas*gasPrice)+' (L1 data fees may be additional).';
   const hash=await guardedWalletSubmission({storage:localStorage,key:txKey(s.w.address),send:()=>wallet.writeContract(simulation.request),onHash:hash=>{pending={hash};showHash(hash);}});
   msg.textContent='Submitted. Waiting for confirmation on Base…';
   const receipt=await client.waitForTransactionReceipt({hash,timeout:60000});
   if(receipt.status!=='success'){localStorage.removeItem(txKey(s.w.address));pending=null;throw Error('Transaction reverted. No mint confirmed.');}
   localStorage.removeItem(txKey(s.w.address));pending=null;
   if(kind!=='mint'){msg.textContent='Allowance transaction confirmed. Refresh the quote and review again before minting.';return;}
   const events=receipt.logs.filter(l=>same(l.address,collection)).flatMap(l=>{try{return [decodeEventLog({abi:mintAbi,data:l.data,topics:l.topics})];}catch{return [];}});
   if(s.selection.mode==='direct'){
    const event=events.find(e=>e.eventName==='Transfer'&&same(e.args.from,zeroAddress)&&same(e.args.to,s.w.address)&&e.args.tokenId===s.selection.tokenId);
    msg.textContent=event?'Island minted successfully. NFT #'+event.args.tokenId+'.':'Transaction confirmed; expected mint event not found. Check BaseScan before retrying.';
   }else{
    const event=events.find(e=>e.eventName==='RandomMintRequested'&&same(e.args.payer,s.w.address)&&same(e.args.region,s.selection.region)&&e.args.price===s.price);
    msg.textContent=event?'Random request #'+event.args.drawId+' confirmed. Follow it in My Mint Requests.':'Transaction confirmed; request ID not found. Check BaseScan before retrying.';
    if(event)onDraw?.(event.args.drawId);
   }
  }catch(e){msg.textContent=(e.shortMessage||e.message||'Transaction not confirmed.')+' Check your wallet before retrying.';}
  finally{lock(false);}
 }
 button.onclick=()=>{
  if(!getWallet().provider){onConnect?.();return;}
  try{selection=normalizeSelection(getSelection());}catch(e){dialog.showModal();clear();msg.textContent=e.message;return;}
  clear();full.checked=false;txLink.hidden=true;el('checkoutSelection').textContent=selection.mode.toUpperCase()+(selection.editionId?' · '+selection.editionId:selection.regionLabel?' · '+selection.regionLabel:'');
  dialog.showModal();void prepare();
 };
 full.onchange=()=>{clear();msg.textContent='Refresh quote to review the selected price option.';};
 review.onclick=()=>void prepare();approve.onclick=()=>void execute('approve');reset.onclick=()=>void execute('reset');send.onclick=()=>void execute('mint');close.onclick=()=>{if(!busy)dialog.close();};dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
}
