import {createPublicClient,http,isAddress,getAddress,isHex,size,keccak256,parseAbi,zeroAddress} from 'viem';
import {base} from 'viem/chains';
import {privateKeyToAccount} from 'viem/accounts';
import {CREATOR_ADDRESS,KEY_ADDRESS,MODE_KEY_PRICES,modePriceForStake,stakingQuoteTypedData,randomStakingQuoteTypedData} from '../src/launch-config.js';

import {normalizeFlexibleQuote,buildFlexibleQuote} from './flexible-quote.js';
import {ownerAllModesConfig,ownerStakeSourceMatches,OWNER_RELEASE_PIN} from '../src/flexible-owner-release.js';
import {flexibleAbi,flexibleDiscountPrice,FLEXIBLE_MODES} from '../src/flexible-checkout.js';

const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const hash32=v=>typeof v==='string'&&isHex(v)&&size(v)===32;
const address=v=>{if(typeof v!=='string'||!isAddress(v)||same(v,zeroAddress))throw Error('Invalid address');return getAddress(v);};
const uint=v=>{if(typeof v!=='string'||!/^\d{1,78}$/.test(v)||BigInt(v)>=2n**256n)throw Error('Invalid integer');return BigInt(v);};
const SLOT='0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const ZERO32='0x'+'00'.repeat(32);
export const BASEFRIEND_MARKET='0x2df05c3238f5d1edf8c03ff78698ff41b84f3997';
export const STAKE_POSITION_ABI=parseAbi(['function stakePosition(uint256 tokenId,address wallet) view returns (uint256 amount,uint256 unlocked,uint256 nextUnlockAt,uint256 localClaimable,uint256 globalClaimable)'])[0];
const collectionAbi=parseAbi([
 'function CREATOR() view returns (address)','function KEY() view returns (address)',
 'function discountVerifier() view returns (address)','function verifierVersion() view returns (uint256)',
 'function quoteNonces(address) view returns (uint256)','function keyMintEnabled() view returns (bool)',
 'function randomMintEnabled() view returns (bool)','function availableInPool(bytes32) view returns (uint256)',
 'function mintOffers(uint256) view returns (uint256 price,string metadataURI)'
]);
// Deployment operator pins an independently reviewed onchain getter for all BaseFriend markets.
// No arbitrary calldata, selector, market, count, block, or price is supplied by the browser.
export function readConfig(env,{ownerMode=false}={}){
 const raw=JSON.parse(env.ISLANDS_STAKE_SOURCE_JSON||'null');
 if(!raw||raw.chainId!==8453||raw.scope!=='all-basefriend-markets'||(ownerMode?!ownerStakeSourceMatches(raw):raw.reviewed!==true)||!hash32(raw.codeHash))throw Error('Stake source not configured');
 const contract=address(raw.contract);
 if(!same(contract,BASEFRIEND_MARKET))throw Error('Wrong BaseFriend contract');
 // The official BaseFriend configuration declares this exact stakePosition function.
 if(Object.hasOwn(raw,'tokenId')||Object.hasOwn(raw,'creator'))throw Error('Obsolete restricted-market configuration');
 const abi=STAKE_POSITION_ABI;
 // Count must be an unscaled whole-key uint256, excluding liquid balances.
 if(raw.unit!=='whole-staked-basefriend-keys')throw Error('Unverified stake units');
 const implementation=raw.implementation?address(raw.implementation):null;
 if(implementation&&!hash32(raw.implementationCodeHash))throw Error('Implementation hash required');
 const rpcUrls=[env.ISLANDS_BASE_RPC_A,env.ISLANDS_BASE_RPC_B].map(x=>new URL(x||''));
 if(rpcUrls.some(x=>x.protocol!=='https:')||rpcUrls[0].origin===rpcUrls[1].origin)throw Error('Two independent Base RPC origins required');
 return {contract,abi,codeHash:raw.codeHash,implementation,implementationCodeHash:raw.implementationCodeHash,rpcUrls:rpcUrls.map(x=>x.href)};
}
export function normalizeRequest(body){
 if(body?.action==='flexible-quote')return {...normalizeFlexibleQuote({...body,action:'quote'}),action:'flexible-quote'};
 const payer=address(body?.payer);
 if(body.action==='preview')return {action:'preview',payer};
 if(body.action!=='quote'||!Object.hasOwn(MODE_KEY_PRICES,body.mode))throw Error('Invalid quote mode');
 const recipient=address(body.recipient??payer);
 if(same(payer,CREATOR_ADDRESS))throw Error('Creator cannot pay self');
 if(body.mode==='direct'){const tokenId=uint(body.tokenId);if(tokenId===0n)throw Error('Invalid token');return {action:'quote',payer,recipient,mode:body.mode,tokenId};}
 const region=body.mode==='blind'?ZERO32:body.region;
 if(!hash32(region)||(body.mode==='regional'&&same(region,ZERO32)))throw Error('Invalid region');
 return {action:'quote',payer,recipient,mode:body.mode,region};
}
const allEqual=values=>values.every(x=>typeof x==='bigint'?x===values[0]:same(x,values[0]));
async function pair(clients,fn){return Promise.all(clients.map(fn));}
// One eth_call per provider and chunk, rather than one HTTP request per market.
// Never fall back to a single provider or trust a partial multicall.
export async function readStakeBatch(client,cfg,ids,payer,blockNumber){
 const contracts=ids.map(id=>({address:cfg.contract,abi:[cfg.abi],functionName:cfg.abi.name,args:[id,payer]}));
 const results=await client.multicall({contracts,blockNumber,allowFailure:false,batchSize:0});
 if(!Array.isArray(results)||results.length!==ids.length)throw Error('Incomplete stake batch');
 if(results.some(x=>!Array.isArray(x)||x.length!==5||x.some(v=>typeof v!=='bigint'||v<0n)||x[1]>x[0]))throw Error('Invalid stake position');
 return results.map(x=>x[0]);
}
// The official BaseFriend index enumerates market IDs and types, never authoritative amounts.
export async function discoverStakeMarkets(fetchPage){
 const types=new Map(),seen=new Set();let cursor=null;
 for(let page=0;page<100;page++){
  const data=await fetchPage(cursor);
  if(!Array.isArray(data?.items))throw Error('Invalid wallet market index');
  for(const item of data.items){
   if(!['creator','club','channel'].includes(item?.type))throw Error('Unknown market type');
   const raw=item.tokenId;
   if(typeof raw!=='string'&&!(typeof raw==='number'&&Number.isSafeInteger(raw)))throw Error('Missing market token ID');
   const id=uint(String(raw));if(id===0n)throw Error('Invalid market token ID');
   const k=id.toString(),type=item.type==='creator'?'creator':'club';
   if(types.has(k)&&types.get(k)!==type)throw Error('Conflicting market type');
   types.set(k,type);
   if(types.size>1000)throw Error('Market index exceeds safety limit');
  }
  const next=data.nextCursor;
  if(next===null||next===undefined)return [...types.keys()].map(id=>BigInt(id));
  if(typeof next!=='string'||!next.length||next.length>2048||seen.has(next))throw Error('Invalid market pagination');
  seen.add(next);cursor=next;
 }
 throw Error('Incomplete wallet market index');
}
async function loadStakeMarkets(payer,env){
 const key=env.BASEFRIEND_APP_API_KEY;
 return discoverStakeMarkets(async cursor=>{
  const q=new URLSearchParams({wallet:payer});if(cursor!==null)q.set('cursor',cursor);
  const response=await fetch('https://basefriend.tech/api/public/basefriend/v1/wallet?'+q,{headers:key?{Authorization:'Bearer '+key}:{},cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error('BaseFriend wallet index unavailable');
  return (await response.json()).data;
 });
}
export async function verifiedStake(clients,cfg,payer,{marketIds,now=BigInt(Math.floor(Date.now()/1000))}={}){
 if(!Array.isArray(marketIds)||marketIds.length>1000||marketIds.some(id=>typeof id!=='bigint'||id<=0n||id>=2n**256n))throw Error('BaseFriend market index required');
 const ids=[...new Set(marketIds)];
 if(clients.length!==2)throw Error('Two RPCs required');
 const chains=await pair(clients,c=>c.getChainId());if(chains.some(x=>x!==8453))throw Error('Wrong chain');
 const heads=await pair(clients,c=>c.getBlockNumber({cacheTime:0}));
 const low=heads[0]<heads[1]?heads[0]:heads[1], high=heads[0]>heads[1]?heads[0]:heads[1];
 if(low<10n||high-low>20n)throw Error('RPC heads disagree');
 const blockNumber=low-10n;
 const blocks=await pair(clients,c=>c.getBlock({blockNumber}));
 if(!blocks[0].hash||!allEqual(blocks.map(x=>x.hash))||blocks.some(x=>x.timestamp!==blocks[0].timestamp||x.timestamp>now+5n||now-x.timestamp>120n))throw Error('Stale or inconsistent stake snapshot');
 const code=await pair(clients,c=>c.getBytecode({address:cfg.contract,blockNumber}));
 if(code.some(x=>!x||x==='0x'||!same(keccak256(x),cfg.codeHash)))throw Error('Stake source code changed');
 const slots=await pair(clients,c=>c.getStorageAt({address:cfg.contract,slot:SLOT,blockNumber}));
 const expected=cfg.implementation?'0x'+'0'.repeat(24)+cfg.implementation.slice(2):ZERO32;
 if(slots.some(x=>!same(x||ZERO32,expected)))throw Error('Stake implementation changed');
 if(cfg.implementation){
  const implementationCode=await pair(clients,c=>c.getBytecode({address:cfg.implementation,blockNumber}));
  if(implementationCode.some(x=>!x||!same(keccak256(x),cfg.implementationCodeHash)))throw Error('Stake implementation code changed');
 }
 let total=0n;
 for(let start=0;start<ids.length;start+=40){
  const chunk=ids.slice(start,start+40);
  const [a,b]=await pair(clients,c=>readStakeBatch(c,cfg,chunk,payer,blockNumber));
  if(a.some((x,i)=>x!==b[i]))throw Error('RPC stake results disagree');
  total+=a.reduce((x,y)=>x+y,0n);
  if(total>=2n**256n)throw Error('Stake total overflow');
 }
 // Recheck block hashes after reads, to fail on a detected reorg.
 const after=await pair(clients,c=>c.getBlock({blockNumber}));
 if(after.some(x=>!same(x.hash,blocks[0].hash)))throw Error('Stake snapshot reorganized');
 return {stakedKeys:total,stakeBlock:blockNumber,stakeBlockHash:blocks[0].hash,marketsChecked:ids.length,marketIndex:'basefriend-wallet'};
}
const serialize=x=>JSON.parse(JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v));
export async function buildQuote({clients,collection,collectionCodeHash,signer,request,stake,now=BigInt(Math.floor(Date.now()/1000))}){
 collection=address(collection);
 if(clients.length!==2||!hash32(collectionCodeHash))throw Error('Verified collection runtime hash required');
 const codes=await pair(clients,c=>c.getBytecode({address:collection,blockNumber:stake.stakeBlock}));
 if(codes.some(code=>!code||code==='0x'||!same(keccak256(code),collectionCodeHash)))throw Error('Collection runtime code mismatch');
 if(same(request.recipient,collection))throw Error('Invalid recipient');
 const read=(c,functionName,args=[])=>c.readContract({address:collection,abi:collectionAbi,functionName,args,blockNumber:stake.stakeBlock});
 async function consensus(name,args=[]){
  const values=await pair(clients,c=>read(c,name,args));
  const canonical=v=>JSON.stringify(serialize(v)).toLowerCase();
  if(canonical(values[0])!==canonical(values[1]))throw Error('Collection RPC state differs');
  return values[0];
 }
 const [creator,key,verifier,version,nonce,enabled]=await Promise.all([consensus('CREATOR'),consensus('KEY'),consensus('discountVerifier'),consensus('verifierVersion'),consensus('quoteNonces',[request.payer]),consensus('keyMintEnabled')]);
 if(!same(creator,CREATOR_ADDRESS)||!same(key,KEY_ADDRESS)||!same(verifier,signer.address)||enabled!==true)throw Error('Collection or verifier not active');
 const common={payer:request.payer,recipient:request.recipient,basePrice:MODE_KEY_PRICES[request.mode],stakedKeys:stake.stakedKeys,stakeBlock:stake.stakeBlock,issuedAt:now,deadline:now+90n,nonce,verifierVersion:version};
 let typed;
 if(request.mode==='direct'){
  const [price,uri]=await consensus('mintOffers',[request.tokenId]);
  if(price!==common.basePrice||typeof uri!=='string'||!uri.startsWith('https://islands-kappa.vercel.app/nft/'))throw Error('Edition unavailable');
  const {stringToHex}=await import('viem');
  typed=stakingQuoteTypedData(collection,{...common,tokenId:request.tokenId,metadataHash:keccak256(stringToHex(uri))});
 }else{
  const [active,available]=await Promise.all([consensus('randomMintEnabled'),consensus('availableInPool',[request.region])]);
  if(active!==true||available===0n)throw Error('Random mint unavailable');
  typed=randomStakingQuoteTypedData(collection,{...common,region:request.region});
 }
 const signature=await signer.signTypedData(typed);
 return serialize({mode:request.mode,quote:typed.message,signature,price:modePriceForStake(request.mode,stake.stakedKeys),verifyingContract:collection,chainId:8453});
}
// Separate v2 configuration: no fallback to legacy collection or signing key.
export function readFlexibleLiveConfig(env){
 if(env.VITE_ISLANDS_USDC_MINT_ENABLED==='true'||env.ISLANDS_STAKE_DISCOUNTS_PAUSED==='true')throw Error('Staking discounts temporarily paused');
 if(env.VERCEL_ENV!=='production'||env.ISLANDS_FLEXIBLE_QUOTE_ENABLED!=='true')throw Error('Flexible quotes are closed');
 const ownerMode=env.ISLANDS_FLEXIBLE_SECURITY_APPROVED==='false'&&env.ISLANDS_FLEXIBLE_OWNER_QUOTES_ENABLED==='true';
 if(env.ISLANDS_FLEXIBLE_SECURITY_APPROVED!=='true'&&!ownerMode)throw Error('Flexible quotes are closed');
 const raw=JSON.parse(env.ISLANDS_FLEXIBLE_DEPLOYMENT_JSON||'null');
 if(ownerMode){
  const c=ownerAllModesConfig(raw);if(!c)throw Error('Pinned owner deployment required');
  readConfig(env,{ownerMode:true});
  const secret=env.ISLANDS_FLEXIBLE_SIGNER_PRIVATE_KEY?.trim();
  if(typeof secret!=='string'||!/^(?:0x)?[0-9a-f]{64}$/i.test(secret))throw Error('Flexible signer not configured');
  const signer=privateKeyToAccount('0x'+secret.replace(/^0x/i,''));
  if(!same(signer.address,OWNER_RELEASE_PIN.signer))throw Error('Pinned signer required');
  return {config:{...c,ownerQuotes:true},signer};
 }
 if(!raw||raw.chainId!==8453||raw.reviewed!==true||!hash32(raw.collectionCodeHash)||!hash32(raw.poolCodeHash)||!Array.isArray(raw.assets)||raw.assets.length<1||raw.assets.length>3)throw Error('Unreviewed flexible deployment');
 const collection=address(raw.collection),pool=address(raw.pool);
 if(same(collection,pool)||same(collection,CREATOR_ADDRESS)||same(pool,CREATOR_ADDRESS)||same(collection,KEY_ADDRESS)||same(pool,KEY_ADDRESS))throw Error('Invalid candidate addresses');
 const assets=raw.assets.map(a=>{
  const token=address(a.address);
  if(a.reviewed!==true||!hash32(a.codeHash)||!Number.isInteger(a.decimals)||a.decimals<0||a.decimals>36||same(token,collection)||same(token,pool))throw Error('Unreviewed payment asset');
  return {address:token,codeHash:a.codeHash,decimals:a.decimals,reviewed:true};
 });
 if(new Set(assets.map(a=>a.address.toLowerCase())).size!==assets.length||!assets.some(a=>same(a.address,KEY_ADDRESS)&&a.decimals===18))throw Error('Invalid payment asset set');
 const signerRaw=env.ISLANDS_FLEXIBLE_SIGNER_PRIVATE_KEY?.trim();
 if(typeof signerRaw!=='string'||! /^(?:0x)?[0-9a-f]{64}$/i.test(signerRaw))throw Error('Flexible signer not configured');
 const signer=privateKeyToAccount('0x'+signerRaw.replace(/^0x/i,''));
 if(same(signer.address,CREATOR_ADDRESS)||same(signer.address,collection)||same(signer.address,pool))throw Error('Use a restricted separate signer');
 return {config:{collection,pool,collectionCodeHash:raw.collectionCodeHash,poolCodeHash:raw.poolCodeHash,assets},signer};
}
// A read-only preview is valid even while minting is closed. No signer or quote is used.
export function readOwnerPreviewConfig(env){
 if(env.VERCEL_ENV!=='production'||env.ISLANDS_FLEXIBLE_SECURITY_APPROVED!=='false'||env.ISLANDS_FLEXIBLE_OWNER_QUOTES_ENABLED!=='true')return null;
 const config=ownerAllModesConfig(JSON.parse(env.ISLANDS_FLEXIBLE_DEPLOYMENT_JSON||'null'));
 if(!config)throw Error('Owner preview configuration invalid');
 return config;
}
export async function buildOwnerStakePreview(clients,config,stake){
 const blockNumber=stake.stakeBlock,asset=config.assets[0];
 const pair=async fn=>{const [a,b]=await Promise.all(clients.map(fn));if(JSON.stringify(serialize(a)).toLowerCase()!==JSON.stringify(serialize(b)).toLowerCase())throw Error('RPC disagreement');return a;};
 if(clients.length!==2||clients[0]===clients[1]||await pair(c=>c.getChainId())!==8453)throw Error('Two Base RPCs required');
 for(const [address,expected] of [[config.collection,config.collectionCodeHash],[config.pool,config.poolCodeHash],[asset.address,asset.codeHash]]){
  const code=await pair(c=>c.getBytecode({address,blockNumber}));if(!code||code==='0x'||!same(keccak256(code),expected))throw Error('Runtime hash mismatch');
 }
 const read=(functionName,args=[])=>pair(c=>c.readContract({address:config.collection,abi:flexibleAbi,functionName,args,blockNumber}));
 const [owner,pool,key,payment,open,randomOpen]=await Promise.all([read('owner'),read('rewardPool'),read('KEY'),read('payments',[asset.address]),read('keyMintEnabled'),read('randomMintEnabled')]);
 if(!same(owner,CREATOR_ADDRESS)||!same(pool,config.pool)||!same(key,asset.address)||payment[0]!==true)throw Error('Unexpected collection state');
 const prices={},basePrices={};
 for(const [mode,index] of Object.entries(FLEXIBLE_MODES)){
  const [base,price]=await Promise.all([read('priceForStake',[asset.address,index,0n]),read('priceForStake',[asset.address,index,stake.stakedKeys])]);
  if(base!==payment[index+1]||base<100n||price!==flexibleDiscountPrice(base,stake.stakedKeys))throw Error('Price mismatch');
  prices[mode]=price;basePrices[mode]=base;
 }
 if(!same(await pair(async c=>(await c.getBlock({blockNumber})).hash),stake.stakeBlockHash))throw Error('Stake snapshot reorganized');
 return serialize({verified:true,...stake,prices,basePrices,paymentToken:asset.address,chainId:8453,collection:config.collection,previewOnly:true,open,randomOpen});
}
export async function evaluateRequest(body,env=process.env){
 if(env.VITE_ISLANDS_USDC_MINT_ENABLED==='true'||env.ISLANDS_STAKE_DISCOUNTS_PAUSED==='true')throw Error('Staking discounts temporarily paused');
 const request=normalizeRequest(body);
 const flexible=request.action==='flexible-quote'?readFlexibleLiveConfig(env):null;
 const ownerPreview=request.action==='preview'?readOwnerPreviewConfig(env):null;
 const cfg=readConfig(env,{ownerMode:flexible?.config?.ownerQuotes===true||!!ownerPreview});
 const clients=cfg.rpcUrls.map(url=>createPublicClient({chain:base,transport:http(url,{timeout:12000,retryCount:2,retryDelay:750})}));
 const marketIds=await loadStakeMarkets(request.payer,env);
 const stake=await verifiedStake(clients,cfg,request.payer,{marketIds});
 if(flexible)return buildFlexibleQuote({clients,...flexible,request,stake});
 if(ownerPreview)return buildOwnerStakePreview(clients,ownerPreview,stake);
 if(request.action==='preview')return serialize({verified:true,...stake,prices:Object.fromEntries(Object.keys(MODE_KEY_PRICES).map(mode=>[mode,modePriceForStake(mode,stake.stakedKeys)]))});
 // The signer is a separate, restricted service key, not the owner's wallet; never expose it.
 if(env.ISLANDS_STAKE_SIGNING_ENABLED!=='true'||!hash32(env.ISLANDS_STAKE_SIGNER_PRIVATE_KEY)||!env.ISLANDS_COLLECTION_ADDRESS||!hash32(env.ISLANDS_COLLECTION_CODE_HASH))throw Error('Quote signing not enabled');
 const signer=privateKeyToAccount(env.ISLANDS_STAKE_SIGNER_PRIVATE_KEY);
 if(same(signer.address,CREATOR_ADDRESS))throw Error('Use a separate signer');
 return buildQuote({clients,collection:env.ISLANDS_COLLECTION_ADDRESS,collectionCodeHash:env.ISLANDS_COLLECTION_CODE_HASH,signer,request,stake});
}
