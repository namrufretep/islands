import {createPublicClient,http,keccak256,parseAbi,zeroAddress} from 'viem';
import {base} from 'viem/chains';
import {verifiedStake,readConfig,discoverStakeMarkets} from '../server/stake-verifier.js';
const contract='0x2df05c3238f5d1edf8c03ff78698ff41b84f3997';
const payer='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1';
const urls=[process.env.ISLANDS_BASE_RPC_A||'https://mainnet.base.org',process.env.ISLANDS_BASE_RPC_B||'https://base-rpc.publicnode.com'];
const clients=urls.map(url=>createPublicClient({chain:base,transport:http(url,{timeout:15000,retryCount:3,retryDelay:1000})}));
const slots=['0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc','0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50'];
const zero='0x'+'00'.repeat(32);
const heights=await Promise.all(clients.map(c=>c.getBlockNumber()));
const blockNumber=(heights[0]<heights[1]?heights[0]:heights[1])-10n;
const codes=await Promise.all(clients.map(c=>c.getBytecode({address:contract,blockNumber})));
if(!codes[0]||codes[0]==='0x'||codes[0]!==codes[1])throw Error('Market runtime mismatch');
const storage=await Promise.all(clients.map(c=>Promise.all(slots.map(slot=>c.getStorageAt({address:contract,slot,blockNumber})))));
if(JSON.stringify(storage[0])!==JSON.stringify(storage[1]))throw Error('Market proxy storage mismatch');
if((storage[0][1]||zero)!==zero)throw Error('Beacon proxy requires separate review');
const implementationSlot=storage[0][0]||zero;
const raw={chainId:8453,scope:'all-basefriend-markets',unit:'whole-staked-basefriend-keys',reviewed:true,contract,codeHash:keccak256(codes[0])};
if(implementationSlot!==zero){
 raw.implementation='0x'+implementationSlot.slice(-40);
 const implementations=await Promise.all(clients.map(c=>c.getBytecode({address:raw.implementation,blockNumber})));
 if(!implementations[0]||implementations[0]!==implementations[1])throw Error('Implementation runtime mismatch');
 raw.implementationCodeHash=keccak256(implementations[0]);
}
const cfg=readConfig({ISLANDS_STAKE_SOURCE_JSON:JSON.stringify(raw),ISLANDS_BASE_RPC_A:urls[0],ISLANDS_BASE_RPC_B:urls[1]});
const categories=new Map();
const load=async wallet=>discoverStakeMarkets(async cursor=>{const q=new URLSearchParams({wallet});if(cursor)q.set('cursor',cursor);const key=process.env.BASEFRIEND_APP_API_KEY;const r=await fetch('https://basefriend.tech/api/public/basefriend/v1/wallet?'+q,{headers:key?{Authorization:'Bearer '+key}:{},signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Wallet index unavailable');const page=(await r.json()).data;for(const item of page.items||[]){const id=String(item.tokenId);if(!categories.has(id))categories.set(id,new Set());categories.get(id).add(item.type);}return page;});
const ids=await load(payer);const stake=await verifiedStake(clients,cfg,payer,{marketIds:ids});
const breakdown={creator:{markets:0,staked:0n},club:{markets:0,staked:0n},channel:{markets:0,staked:0n},clubChannelAlias:{markets:0,staked:0n}};
for(let i=0;i<ids.length;i+=40){
 const chunk=ids.slice(i,i+40);
 const {readStakeBatch}=await import('../server/stake-verifier.js');
 const [a,b]=await Promise.all(clients.map(c=>readStakeBatch(c,cfg,chunk,payer,stake.stakeBlock)));
 for(let j=0;j<chunk.length;j++){
  if(a[j]!==b[j])throw Error('Per-market stake disagreement');
  const types=categories.get(String(chunk[j]));
  if(!types||!types.size)throw Error('Missing market classification');
  const type=types.size===1?[...types][0]:'clubChannelAlias';
  if(!Object.hasOwn(breakdown,type))throw Error('Unknown market classification');
  breakdown[type].markets++;breakdown[type].staked+=a[j];
 }
}
if(Object.values(breakdown).reduce((a,b)=>a+b.staked,0n)!==stake.stakedKeys)throw Error('Category totals do not reconcile');
const after=await Promise.all(clients.map(c=>c.getBlock({blockNumber:stake.stakeBlock})));
if(after.some(b=>b.hash!==stake.stakeBlockHash))throw Error('Stake snapshot reorganized');
const collection='0xa974c0e96393c6daf054fe0d7a9f16112eac0c8f';
const launchAbi=parseAbi(['function entropy() view returns(address)','function entropyProvider() view returns(address)','function entropyCallbackGas() view returns(uint32)','function discountVerifier() view returns(address)','function keyMintEnabled() view returns(bool)','function randomMintEnabled() view returns(bool)','function priceForStake(address,uint8,uint256) view returns(uint256)']);
console.log('STAKE_CATEGORY_OBSERVATIONS '+JSON.stringify({block:String(stake.stakeBlock),markets:stake.marketsChecked,total:String(stake.stakedKeys),breakdown:Object.fromEntries(Object.entries(breakdown).map(([k,v])=>[k,{markets:v.markets,staked:String(v.staked)}]))}));
const pythTx='0xcc764a0ffe12c85b037a35c9f76f0f03e824127b99f856203cf2487333415b83';
const pythPayload='0x17ee8eab0000000000000000000000006e7d74fa7d5c90fef9f0512987605a6d546181bb00000000000000000000000052deaa1c84233f7bb8c8a45baede41091c616506000000000000000000000000000000000000000000000000000000000007a120';
const receipts=await Promise.all(clients.map(async c=>{
 const [tx,rc,fin]=await Promise.all([c.getTransaction({hash:pythTx}),c.getTransactionReceipt({hash:pythTx}),c.getBlock({blockTag:'finalized'})]);
 if(tx.from.toLowerCase()!==payer||tx.to?.toLowerCase()!==collection||tx.nonce!==18431||tx.input.toLowerCase()!==pythPayload||tx.value!==0n||rc.status!=='success'||tx.blockHash!==rc.blockHash||(await c.getBlock({blockNumber:rc.blockNumber})).hash!==rc.blockHash)throw Error('Pyth transaction identity mismatch');
 return {block:String(rc.blockNumber),blockHash:rc.blockHash,finalizedTip:String(fin.number),finalized:fin.number>=rc.blockNumber};
}));
console.log('PYTH_RECEIPTS '+JSON.stringify(receipts));
if(receipts[0].blockHash!==receipts[1].blockHash)throw Error('Receipt block disagreement');
const finalHeights=await Promise.all(clients.map(async c=>(await c.getBlock({blockTag:'finalized'})).number));
const finalBlock=finalHeights.reduce((a,b)=>a<b?a:b);
if(receipts.some(r=>!r.finalized))throw Error('Pyth receipt included; finality pending on at least one RPC');
const {flexibleDiscountPrice}=await import('../src/flexible-checkout.js');
const keyToken='0xb0ca1e094a1779018b194ac6151ece8d6f05db07';
const actual=await Promise.all(clients.map(async c=>{
 const read=(functionName,args=[])=>c.readContract({address:collection,abi:launchAbi,functionName,args,blockNumber:finalBlock});
 const [entropy,provider,gas,verifier,open,random]=await Promise.all(['entropy','entropyProvider','entropyCallbackGas','discountVerifier','keyMintEnabled','randomMintEnabled'].map(n=>read(n)));
 console.log('PYTH_STATE '+JSON.stringify({block:String(finalBlock),entropy,provider,gas:String(gas),verifier,open,random}));
 if(entropy.toLowerCase()!=='0x6e7d74fa7d5c90fef9f0512987605a6d546181bb'||provider.toLowerCase()!=='0x52deaa1c84233f7bb8c8a45baede41091c616506'||Number(gas)!==500000||open||random)throw Error(receipts.some(r=>!r.finalized)?'Pyth receipt included but finality pending':'Unexpected finalized Pyth or closed-mint state');
 const prices=[];
 for(const mode of [0,1,2]){
  const basePrice=await read('priceForStake',[keyToken,mode,0n]);
  const tierPrices=[];
  for(const keys of [0n,1n,5n,15n,30n,50n,stake.stakedKeys]){
   const price=await read('priceForStake',[keyToken,mode,keys]);
   if(price!==flexibleDiscountPrice(basePrice,keys))throw Error('Onchain discount schedule mismatch');
   tierPrices.push({keys:String(keys),price:String(price)});
  }
  prices.push({mode,basePrice:String(basePrice),tierPrices});
 }
 return {block:String(finalBlock),blockHash:(await c.getBlock({blockNumber:finalBlock})).hash,entropy,provider,gas:String(gas),verifier,open,random,prices};
}));
if(JSON.stringify(actual[0])!==JSON.stringify(actual[1]))throw Error('Collection discount RPC disagreement');
const abi=parseAbi(['function paymentToken() view returns (address)','function balanceOf(address wallet,uint256 tokenId) view returns(uint256)']);
const payment=await Promise.all(clients.map(c=>c.readContract({address:contract,abi,functionName:'paymentToken',blockNumber:stake.stakeBlock})));
const liquid=await Promise.all(clients.map(c=>c.readContract({address:contract,abi,functionName:'balanceOf',args:[payer,163n],blockNumber:stake.stakeBlock})));
const empty=await verifiedStake(clients,cfg,'0x0000000000000000000000000000000000000001',{marketIds:[163n]});
if(payment.some(x=>x.toLowerCase()!=='0xb0ca1e094a1779018b194ac6151ece8d6f05db07')||liquid[0]!==liquid[1]||empty.stakedKeys!==0n)throw Error('Market sanity check failed');
const report={status:'dual_rpc_read_success',source:{...raw,reviewed:false},snapshot:{block:String(stake.stakeBlock),hash:stake.stakeBlockHash,totalStaked:String(stake.stakedKeys),marketsChecked:stake.marketsChecked,creator163Liquid:String(liquid[0]),emptyWalletStaked:String(empty.stakedKeys)},breakdown:Object.fromEntries(Object.entries(breakdown).map(([k,v])=>[k,{markets:v.markets,staked:String(v.staked)}])),collection:actual[0],notes:'Source code, index completeness and upgrade authority review still required before signing. No transactions.'};
console.log('BASEFRIEND_SOURCE_REPORT '+JSON.stringify(report));
