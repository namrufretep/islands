import {isAddress,getAddress,keccak256,stringToHex,parseAbi,zeroAddress} from 'viem';
import {CREATOR_ADDRESS,KEY_ADDRESS,canonicalTokenId} from '../src/launch-config.js';
import {FLEXIBLE_MODES,flexibleAbi,flexibleTypedData,flexibleDiscountPrice} from '../src/flexible-checkout.js';
import {OWNER_RELEASE_PIN} from '../src/flexible-owner-release.js';
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const hash=v=>typeof v==='string'&&/^0x[0-9a-f]{64}$/i.test(v)&&!/^0x0+$/.test(v);
const addr=v=>{if(typeof v!=='string'||!isAddress(v)||same(v,zeroAddress))throw Error('Invalid address');return getAddress(v);};
const uint=v=>{if(typeof v!=='string'||!/^\d{1,78}$/.test(v)||BigInt(v)>=2n**256n)throw Error('Invalid integer');return BigInt(v);};
const ZERO32='0x'+'00'.repeat(32);
const serialize=x=>JSON.parse(JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v));
const canonical=v=>JSON.stringify(serialize(v)).toLowerCase();
const poolAbi=parseAbi(['function collection() view returns (address)','function creator() view returns (address)','function contribution(uint256) view returns (uint256)']);
const tokenAbi=parseAbi(['function decimals() view returns (uint8)']);
export function normalizeFlexibleQuote(body){
 const payer=addr(body?.payer),recipient=addr(body?.recipient??payer),paymentToken=addr(body?.paymentToken);
 if(body?.action!=='quote'||!Object.hasOwn(FLEXIBLE_MODES,body.mode)||same(payer,CREATOR_ADDRESS))throw Error('Invalid quote request');
 const common={payer,recipient,paymentToken,mode:body.mode};
 if(body.mode==='direct'){const tokenId=uint(body.tokenId);if(tokenId===0n)throw Error('Invalid edition');return {...common,tokenId};}
 const region=body.mode==='blind'?ZERO32:body.region;
 if(!hash(region)&&!(body.mode==='blind'&&region===ZERO32))throw Error('Invalid region');
 return {...common,region};
}
// Internal, not a public endpoint. stake must come from the existing verifiedStake service;
// neither the browser nor an unreviewed payment token may supply a price or stake amount.
export async function buildFlexibleQuote({clients,config,signer,request,stake,now=BigInt(Math.floor(Date.now()/1000))}){
 const collection=addr(config.collection),pool=addr(config.pool),token=addr(request.paymentToken);
 if(!Array.isArray(clients)||clients.length!==2||clients[0]===clients[1]||!hash(config.collectionCodeHash)||!hash(config.poolCodeHash)||same(collection,pool)||same(signer.address,CREATOR_ADDRESS)||same(request.recipient,collection)||same(request.recipient,pool))throw Error('Unverified deployment');
 const asset=config.assets?.find(a=>same(a.address,token));
 const p=OWNER_RELEASE_PIN;
 const ownerAsset=config.ownerQuotes===true&&config.authorization==='owner-operated-all-modes'&&config.externalAudit===false&&config.reviewed===false&&config.assets?.length===1&&same(collection,p.collection)&&same(pool,p.pool)&&same(config.collectionCodeHash,p.collectionCodeHash)&&same(config.poolCodeHash,p.poolCodeHash)&&same(signer.address,p.signer)&&same(token,p.asset.address)&&asset?.reviewed===false&&same(asset.codeHash,p.asset.codeHash)&&asset.decimals===18;
 if(!asset||(!ownerAsset&&asset.reviewed!==true)||!hash(asset.codeHash)||!Number.isInteger(asset.decimals)||asset.decimals<0||asset.decimals>36)throw Error('Payment token not reviewed');
 if(typeof stake.stakeBlock!=='bigint'||stake.stakeBlock<1n||!hash(stake.stakeBlockHash)||typeof stake.stakedKeys!=='bigint'||stake.stakedKeys<0n||stake.stakedKeys>=2n**256n)throw Error('Verified stake required');
 const blockNumber=stake.stakeBlock;
 const pair=async fn=>{const values=await Promise.all(clients.map(fn));if(canonical(values[0])!==canonical(values[1]))throw Error('RPC disagreement');return values[0];};
 if(await pair(c=>c.getChainId())!==8453)throw Error('Wrong chain');
 const snapshot=await pair(async c=>{const b=await c.getBlock({blockNumber});return {hash:b.hash,timestamp:b.timestamp};});
 if(!same(snapshot.hash,stake.stakeBlockHash)||snapshot.timestamp>now+5n||now-snapshot.timestamp>120n)throw Error('Stale stake snapshot');
 for(const [address,expected] of [[collection,config.collectionCodeHash],[pool,config.poolCodeHash],[token,asset.codeHash]]){
  const code=await pair(c=>c.getBytecode({address,blockNumber}));if(!code||code==='0x'||!same(keccak256(code),expected))throw Error('Runtime hash mismatch');
 }
 const read=(name,args=[])=>pair(c=>c.readContract({address:collection,abi:flexibleAbi,functionName:name,args,blockNumber}));
 const pr=(name,args=[])=>pair(c=>c.readContract({address:pool,abi:poolAbi,functionName:name,args,blockNumber}));
 const [owner,creator,key,actualPool,verifier,version,nonce,enabled,pc,po,share,decimals]=await Promise.all([
 read('owner'),read('CREATOR'),read('KEY'),read('rewardPool'),read('discountVerifier'),read('verifierVersion'),read('quoteNonces',[request.payer]),read('keyMintEnabled'),pr('collection'),pr('creator'),pr('contribution',[100n]),pair(c=>c.readContract({address:token,abi:tokenAbi,functionName:'decimals',blockNumber}))]);
 if(!same(owner,CREATOR_ADDRESS)||!same(creator,CREATOR_ADDRESS)||!same(key,KEY_ADDRESS)||!same(actualPool,pool)||!same(pc,collection)||!same(po,CREATOR_ADDRESS)||(typeof share!=='bigint'||share<0n||share>100n)||!same(verifier,signer.address)||enabled!==true||decimals!==asset.decimals)throw Error('Collection, token or verifier not active');
 if(ownerAsset&&share!==15n)throw Error('Owner launch reward policy changed');
 const mode=FLEXIBLE_MODES[request.mode];
 const [basePrice,price]=await Promise.all([read('priceForStake',[token,mode,0n]),read('priceForStake',[token,mode,stake.stakedKeys])]);
 if(flexibleDiscountPrice(basePrice,stake.stakedKeys)!==price)throw Error('Discount mismatch');
 const common={payer:request.payer,recipient:request.recipient,paymentToken:token,basePrice,stakedKeys:stake.stakedKeys,stakeBlock:blockNumber,issuedAt:now,deadline:now+90n,nonce,verifierVersion:version};
 let message;
 if(request.mode==='direct'){
  const [listed,uri]=await read('mintOffers',[request.tokenId]);
  const m=/^https:\/\/islands-kappa\.vercel\.app\/nft\/(\d{6}-[NS])\.json$/.exec(uri);
  if(!listed||!m||BigInt(canonicalTokenId(m[1]))!==request.tokenId)throw Error('Edition unavailable');
  const metadataHash=keccak256(stringToHex(uri)),edition=await read('editions',[request.tokenId]);
  if(!same(metadataHash,edition[0]))throw Error('Edition metadata changed');
  message={...common,tokenId:request.tokenId,metadataHash};
 }else{
  const [active,available,pending]=await Promise.all([read('randomMintEnabled'),read('availableInPool',[request.region]),read('pendingDrawForPayer',[request.payer])]);
  if(active!==true||available===0n||pending!==0n)throw Error('Random mint unavailable');
  message={...common,region:request.region};
 }
 const finalHash=await pair(async c=>(await c.getBlock({blockNumber})).hash);
 if(!same(finalHash,snapshot.hash))throw Error('Snapshot reorganized');
 const signature=await signer.signTypedData(flexibleTypedData(collection,request.mode,message));
 return serialize({mode:request.mode,quote:message,signature,price,verifyingContract:collection,chainId:8453});
}
