import {createPublicClient,http,parseAbi,formatUnits,zeroAddress} from 'viem';
import {base} from 'viem/chains';
import {OWNER_RELEASE_PIN as p} from '../src/flexible-owner-release.js';
import {USDC_ASSET} from '../src/usdc-payment.js';
import {assertRecoveryDeployment} from '../src/flexible-recovery.js';
const clients=['https://base.publicnode.com','https://mainnet.base.org'].map(url=>createPublicClient({chain:base,transport:http(url,{timeout:20000,retryCount:3,retryDelay:1500})}));
const abi=parseAbi(['function MINT_PROCEEDS_RECIPIENT() view returns(address)','function drawCount() view returns(uint256)','function pendingDraws() view returns(uint256)','function escrowed(address) view returns(uint256)','function randomClaims(uint256) view returns(uint256 tokenId,address payer,address recipient,address paymentToken,uint256 price)','function getDraw(uint256) view returns((uint256 id,uint64 sequence,uint64 expiresAt,address payer,address recipient,address paymentToken,bytes32 region,uint256 price,uint256 word,bool ready))','function randomRefunds(address,address) view returns(uint256)','function issuedCount() view returns(uint256)','function keyMintEnabled() view returns(bool)','function randomMintEnabled() view returns(bool)','event RandomMintRequested(uint256 indexed drawId,uint64 indexed sequence,address indexed payer,address paymentToken,bytes32 region,uint256 price)','event RandomMintAllocated(uint256 indexed drawId,uint256 indexed tokenId)','event RandomMintClaimed(uint256 indexed drawId,uint256 indexed tokenId)','event RandomMintExpired(uint256 indexed drawId,address indexed payer,address indexed paymentToken,uint256 refund)','event PaidMint(uint256 indexed tokenId,address indexed payer,address indexed recipient,address paymentToken,uint256 price,address payout)']);
const tokenAbi=parseAbi(['function balanceOf(address) view returns(uint256)','event Transfer(address indexed from,address indexed to,uint256 value)']);
const poolAbi=parseAbi(['function openRound() view returns(uint256)','function roundPolicy(uint256) view returns(uint16,uint32,uint16[],uint256)','function liabilities(address) view returns(uint256)']);
const same=(a,b)=>a?.toLowerCase()===b?.toLowerCase(), ser=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?String(v):v);
const heads=await Promise.all(clients.map(c=>c.getBlock({blockTag:'finalized'})));
const blockNumber=heads.reduce((n,h)=>h.number<n?h.number:n,heads[0].number);
const snaps=[];
for(const c of clients){
 await assertRecoveryDeployment(c,{...p,assets:[p.asset,USDC_ASSET]},blockNumber);
 const cr=(functionName,args=[])=>({address:p.collection,abi,functionName,args});
 const tr=(address)=>({address:USDC_ASSET.address,abi:tokenAbi,functionName:'balanceOf',args:[address]});
 const pr=(functionName,args=[])=>({address:p.pool,abi:poolAbi,functionName,args});
 const [payout,count,pending,escrow,issued,paid,random,round,liability]=await c.multicall({contracts:[cr('MINT_PROCEEDS_RECIPIENT'),cr('drawCount'),cr('pendingDraws'),cr('escrowed',[USDC_ASSET.address]),cr('issuedCount'),cr('keyMintEnabled'),cr('randomMintEnabled'),pr('openRound'),pr('liabilities',[USDC_ASSET.address])],blockNumber,allowFailure:false});
 if(count>200n)throw Error('Draw count exceeds bounded diagnostic range');
 const [ownerBalance,contractBalance,poolBalance,policy]=await c.multicall({contracts:[tr(payout),tr(p.collection),tr(p.pool),pr('roundPolicy',[round])],blockNumber,allowFailure:false});
 const ids=Array.from({length:Number(count)},(_,i)=>BigInt(i+1));
 const active=ids.length?await c.multicall({contracts:ids.flatMap(id=>[cr('randomClaims',[id]),cr('getDraw',[id])]),blockNumber,allowFailure:false}):[];
 const states=ids.map((id,i)=>({id,claim:active[i*2],draw:active[i*2+1]})).filter(x=>x.claim[0]!==0n||x.draw.id!==0n);
 const block=await c.getBlock({blockNumber});
 const snapshot={blockNumber,blockHash:block.hash,timestamp:new Date(Number(block.timestamp)*1000).toISOString(),payout,count,pending,escrow,issued,paid,random,round,liability,ownerBalance,contractBalance,poolBalance,policy,states};
 console.log('SNAPSHOT',ser(snapshot));snaps.push(snapshot);
}
if(ser(snaps[0])!==ser(snaps[1]))throw Error('RPC snapshot disagreement');
console.log('VERIFIED_STATE',ser(snaps[0]));
// Recent cutover block through finalized head, in small ranges; receipts bind actual token transfers.
const c=clients[0],start=69800641n,events=abi.filter(x=>x.type==='event');
let logs=[];
for(let from=start;from<=blockNumber;from+=9999n){const to=from+9998n<blockNumber?from+9998n:blockNumber;const l=await c.getLogs({address:p.collection,events,fromBlock:from,toBlock:to,strict:true});logs.push(...l);}
const requested=logs.filter(l=>l.eventName==='RandomMintRequested'&&same(l.args.paymentToken,USDC_ASSET.address));
for(const l of requested){
 const id=l.args.drawId;
 const allocated=logs.find(x=>x.eventName==='RandomMintAllocated'&&x.args.drawId===id);
 const claimed=logs.find(x=>x.eventName==='RandomMintClaimed'&&x.args.drawId===id);
 const expired=logs.find(x=>x.eventName==='RandomMintExpired'&&x.args.drawId===id);
 console.log('DRAW',ser({id,mode:l.args.region==='0x'+'00'.repeat(32)?'Discovery':'Expedition',price:l.args.price,payer:l.args.payer,request:l.transactionHash,tokenId:allocated?.args.tokenId,claim:claimed?.transactionHash,expired:expired?.transactionHash}));
 if(claimed){
 const receipt=await c.getTransactionReceipt({hash:claimed.transactionHash});
 const {decodeEventLog}=await import('viem');
 const transfers=receipt.logs.filter(x=>same(x.address,USDC_ASSET.address)).flatMap(x=>{try{return [decodeEventLog({abi:tokenAbi,data:x.data,topics:x.topics}).args]}catch{return []}});
 const creator=transfers.filter(t=>same(t.from,p.collection)&&same(t.to,snaps[0].payout)).reduce((n,t)=>n+t.value,0n);
 const reward=transfers.filter(t=>same(t.from,p.collection)&&same(t.to,p.pool)).reduce((n,t)=>n+t.value,0n);
 if(receipt.status!=='success'||creator+reward!==l.args.price)throw Error('Claim transfer mismatch');
 console.log('CLAIM_PAYOUT',ser({id,hash:claimed.transactionHash,creator:formatUnits(creator,6),reward:formatUnits(reward,6),tokenId:claimed.args.tokenId}));
 }
}
console.log('REQUESTS_USDC',requested.length);
