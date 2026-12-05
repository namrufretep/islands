import {parseAbi,keccak256,isAddress,zeroAddress,encodeFunctionData,decodeEventLog,formatUnits,toHex} from 'viem';
import {CREATOR_ADDRESS,KEY_ADDRESS} from './launch-config.js';
import {assertFlexibleWallet,flexiblePendingKey} from './flexible-transactions.js';
import {parseDrawId} from './random-mint-recovery.js';
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const hash=v=>typeof v==='string'&&/^0x[0-9a-f]{64}$/i.test(v);
export const recoveryAbi=parseAbi([
 'function CREATOR() view returns (address)','function KEY() view returns (address)','function rewardPool() view returns (address)',
 'function nextDraw() view returns (uint256)','function pendingDrawForPayer(address) view returns (uint256)',
 'function getDraw(uint256) view returns ((uint256 id,uint64 sequence,uint64 expiresAt,address payer,address recipient,address paymentToken,bytes32 region,uint256 price,uint256 word,bool ready))',
 'function randomClaims(uint256) view returns (uint256 tokenId,address payer,address recipient,address paymentToken,uint256 price)',
 'function randomRefunds(address,address) view returns (uint256)','function entropyRequestStatus(uint256) view returns (uint8)',
 'function allocateRandomMint(uint256) returns (uint256)','function expireRandomMint(uint256)','function claimRandomMint(uint256,address)','function withdrawRandomRefund(address)','function recoverRandomMint(uint256,bytes32,bytes32)',
 'event RandomMintAllocated(uint256 indexed drawId,uint256 indexed tokenId)','event RandomMintExpired(uint256 indexed drawId,address indexed payer,address indexed paymentToken,uint256 refund)',
 'event RandomMintClaimed(uint256 indexed drawId,uint256 indexed tokenId)','event RandomRefundWithdrawn(address indexed payer,address indexed paymentToken,uint256 amount)','event RandomnessReceived(uint256 indexed drawId)'
]);
export const flexibleRewardsAbi=parseAbi(['function collection() view returns (address)','function creator() view returns (address)','function paidPurchases() view returns (uint256)','function openRound() view returns (uint256)','function roundPolicy(uint256) view returns (uint16,uint32,uint16[],uint256)','function configureNextRound(uint256,uint16,uint32,uint16[])','event RewardPolicyScheduled(uint256 indexed round,uint16 contributionBps,uint32 target,uint16[] shares)','function funds(uint256,address) view returns (uint256)','function claimable(address,address) view returns (uint256)','function claim(address)','event PrizeClaimed(address indexed winner,address indexed paymentToken,uint256 amount)']);
const tokenAbi=parseAbi(['function decimals() view returns (uint8)']);
export async function assertRecoveryDeployment(client,c,blockNumber){
 if(!c||await client.getChainId()!==8453)throw Error('Verified Base deployment required');
 for(const [address,expected] of [[c.collection,c.collectionCodeHash],[c.pool,c.poolCodeHash],...c.assets.map(a=>[a.address,a.codeHash])]){
  const code=await client.getBytecode({address,blockNumber});if(!code||code==='0x'||!same(keccak256(code),expected))throw Error('Runtime hash mismatch');
 }
 const read=(address,abi,functionName,args=[])=>client.readContract({address,abi,functionName,args,blockNumber});
 const [creator,key,pool,collection,poolCreator]=await Promise.all([read(c.collection,recoveryAbi,'CREATOR'),read(c.collection,recoveryAbi,'KEY'),read(c.collection,recoveryAbi,'rewardPool'),read(c.pool,flexibleRewardsAbi,'collection'),read(c.pool,flexibleRewardsAbi,'creator')]);
 if(!same(creator,CREATOR_ADDRESS)||!same(key,KEY_ADDRESS)||!same(pool,c.pool)||!same(collection,c.collection)||!same(poolCreator,CREATOR_ADDRESS))throw Error('Deployment binding mismatch');
 for(const a of c.assets)if(await read(a.address,tokenAbi,'decimals')!==a.decimals)throw Error('Asset decimals changed');
 return read;
}
export function recoveryActions({draw,claim,account,id,head,status,now}){
 const own=id>0n&&draw?.id===id&&same(draw.payer,account);
 const ownClaim=id>0n&&claim?.[0]>0n&&same(claim[1],account);
 return {own,ownClaim,allocate:own&&draw.ready&&id===head,expire:own&&!draw.ready&&id===head&&now>=draw.expiresAt&&status===1,recover:own&&!draw.ready&&(status===1||status===3)};
}
export async function readRecovery(client,config,account,input){
 if(!isAddress(account)||same(account,zeroAddress))throw Error('Connect wallet');
 const b=await client.getBlock(),read=await assertRecoveryDeployment(client,config,b.number);
 const cr=(n,a=[])=>read(config.collection,recoveryAbi,n,a);
 const [pending,head,refunds]=await Promise.all([cr('pendingDrawForPayer',[account]),cr('nextDraw'),Promise.all(config.assets.map(async a=>({...a,amount:await cr('randomRefunds',[account,a.address])})))]);
 const id=input?parseDrawId(input):pending;
 const [draw,claim]=id>0n?await Promise.all([cr('getDraw',[id]),cr('randomClaims',[id])]):[null,null];
 let status=null;if(draw?.id===id&&id>0n&&!draw.ready&&same(draw.payer,account)){try{status=await cr('entropyRequestStatus',[id]);}catch{}}
 const actions=recoveryActions({draw,claim,account,id,head,status,now:b.timestamp});
 if((actions.own&&!config.assets.some(a=>same(a.address,draw.paymentToken)))||(actions.ownClaim&&!config.assets.some(a=>same(a.address,claim[3]))))throw Error('Original payment asset not reviewed');
 if(!same((await client.getBlock({blockNumber:b.number})).hash,b.hash))throw Error('Base snapshot changed');
 return {id,head,draw,claim,status,actions,refunds};
}
export function recoveryPlan(s,action,token,proof=[]){
 let functionName,args=[],event;
 if(action==='allocate'&&s.actions.allocate){functionName='allocateRandomMint';args=[s.id];event='RandomMintAllocated';}
 else if(action==='expire'&&s.actions.expire){functionName='expireRandomMint';args=[s.id];event='RandomMintExpired';}
 else if(action==='claim'&&s.actions.ownClaim){functionName='claimRandomMint';args=[s.id,zeroAddress];event='RandomMintClaimed';}
 else if(action==='refund'&&s.refunds.some(a=>same(a.address,token)&&a.amount>0n)){functionName='withdrawRandomRefund';args=[token];event='RandomRefundWithdrawn';}
 else if(action==='recover'&&s.actions.recover&&proof.length===2&&proof.every(hash)){functionName='recoverRandomMint';args=[s.id,...proof];event='RandomnessReceived';}
 else throw Error('Recovery action unavailable');
 return {data:encodeFunctionData({abi:recoveryAbi,functionName,args}),event,id:action==='refund'?undefined:s.id,token:action==='refund'?token:undefined,amount:action==='refund'?s.refunds.find(a=>same(a.address,token)).amount:undefined};
}
export async function readFlexibleRewards(client,config,account){
 const b=await client.getBlock(),read=await assertRecoveryDeployment(client,config,b.number),pr=(n,a=[])=>read(config.pool,flexibleRewardsAbi,n,a);
 const [paid,round]=await Promise.all([pr('paidPurchases'),pr('openRound')]);
 const [bps,target,shares,startPaid]=await pr('roundPolicy',[round]);
 if(target<1||paid<startPaid||paid-startPaid>=BigInt(target)||bps>10000||shares.length<1||shares.length>10||shares.reduce((a,b)=>a+b,0)!==10000)throw Error('Reward round mismatch');
 const assets=await Promise.all(config.assets.map(async a=>({...a,fund:await pr('funds',[round,a.address]),claimable:account&&isAddress(account)?await pr('claimable',[account,a.address]):0n})));
 if(!same((await client.getBlock({blockNumber:b.number})).hash,b.hash))throw Error('Base snapshot changed');
 return {paid,round,remaining:BigInt(target)-(paid-startPaid),target,bps,shares,assets};
}
// User-confirmed zero-value recovery/reward transactions share the checkout lock.
export async function executeRecoveryAction({client,config,wallet,getWallet,storage,locks,prepare,onStatus=()=>{},onHash=()=>{}}){
 if(!(config?.transactions||config?.recoveryTransactions)||!locks?.request||!storage)throw Error('Recovery transactions disabled or safe locking unavailable');
 const key=flexiblePendingKey(config.collection,wallet.address);
 return locks.request(key,{ifAvailable:true},async lock=>{
  if(!lock||storage.getItem(key))throw Error('Previous transaction unresolved. Check wallet.');
  await assertFlexibleWallet(wallet,getWallet);
  const p=await prepare();
  if(!same(p.to,config.collection)&&!same(p.to,config.pool))throw Error('Unexpected transaction target');
  if(!config.transactions&&config.recoveryTransactions&&!(same(p.to,config.collection)&&['RandomMintAllocated','RandomMintExpired','RandomMintClaimed','RandomRefundWithdrawn','RandomnessReceived'].includes(p.event)||same(p.to,config.pool)&&p.event==='PrizeClaimed'))throw Error('Recovery-only transaction not allowed');
  const tx={account:wallet.address,to:p.to,data:p.data,value:0n};
  await client.call(tx);
  const [gas,gasPrice,balance]=await Promise.all([client.estimateGas(tx),client.getGasPrice(),client.getBalance({address:wallet.address})]);
  if(balance<=gas*gasPrice)throw Error('Insufficient ETH for estimated gas');
  onStatus('Estimated execution gas '+formatUnits(gas*gasPrice,18)+' ETH; L1 fees extra. Confirm in wallet.');
  await assertFlexibleWallet(wallet,getWallet);
  storage.setItem(key,JSON.stringify({state:'unknown',to:p.to,dataHash:keccak256(p.data),value:'0',action:p.event}));
  let h;try{h=await wallet.provider.request({method:'eth_sendTransaction',params:[{chainId:'0x2105',from:wallet.address,to:p.to,data:p.data,value:toHex(0n)}]});}catch(e){if(Number(e?.code)===4001)storage.removeItem(key);throw e;}
  if(!hash(h))throw Error('Unknown submission; do not retry');
  storage.setItem(key,JSON.stringify({state:'submitted',hash:h,to:p.to,dataHash:keccak256(p.data),value:'0',action:p.event}));onHash(h);
  const receipt=await client.waitForTransactionReceipt({hash:h,confirmations:2,timeout:60000}),actual=await client.getTransaction({hash:h});
  if(!same(receipt.transactionHash,h)||!same(actual.hash,h)||!same(actual.from,wallet.address)||!same(actual.to,p.to)||!same(actual.input,p.data)||actual.value!==0n)throw Error('Transaction identity mismatch');
  if(receipt.status==='reverted'){storage.removeItem(key);throw Error('Transaction reverted');}
  const events=receipt.logs.filter(l=>same(l.address,p.to)).flatMap(l=>{try{return [decodeEventLog({abi:same(p.to,config.pool)?flexibleRewardsAbi:recoveryAbi,data:l.data,topics:l.topics})];}catch{return [];}});
  if(!events.some(e=>e.eventName===p.event&&(p.id===undefined||e.args.drawId===p.id)&&(p.round===undefined||e.args.round===p.round)&&(p.bps===undefined||e.args.contributionBps===p.bps)&&(p.target===undefined||e.args.target===p.target)&&(p.shares===undefined||JSON.stringify(e.args.shares)===JSON.stringify(p.shares))&&(p.token===undefined||same(e.args.paymentToken,p.token))&&(p.amount===undefined||(e.args.amount??e.args.refund)===p.amount)&&(e.args.payer===undefined||same(e.args.payer,wallet.address))&&(e.args.winner===undefined||same(e.args.winner,wallet.address))))throw Error('Expected recovery event missing; inspect transaction before retrying');
  storage.removeItem(key);return h;
 });
}
