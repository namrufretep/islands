// Closed production checkout preflight. Read-only RPC and HTTPS GET only.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createPublicClient,http,parseAbi,keccak256,stringToHex,encodeFunctionData} from 'viem';
import {base} from 'viem/chains';
import {flexibleAbi,flexibleDiscountPrice,encodeFlexibleMint} from '../src/flexible-checkout.js';
import {flexibleBrowserConfig,readFlexibleSnapshot} from '../src/flexible-browser-checkout.js';
import {readFlexibleLiveConfig} from '../server/stake-verifier.js';
const owner='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1',signer='0x74276eEeb92f1bc63f3ae7289e4041c61ba781b4'.toLowerCase(),collection='0xa974c0e96393c6daf054fe0d7a9f16112eac0c8f',pool='0x0f9cc51fe4d2196be5be4268a2f9bef55c3cc3ab',key='0xb0ca1e094a1779018b194ac6151ece8d6f05db07';
const config={chainId:8453,collection,pool,collectionCodeHash:'0xfd899dc024f83edb8a568f9ae85fa9202bf7a5fa8789837d4a7892c715265b45',poolCodeHash:'0xca9b18fa660d9f8ac46b39f683ed3a0b7ca92bfa56a9c23f6014fba719795c05',assets:[{address:key,codeHash:'0xba51b1b04be09239826773340c718adef2daa97c73c1f4b6d358a8e0ce69190d',decimals:18,label:'$KEY',reviewed:false}],reviewed:false};
const source=JSON.parse(readFileSync('docs/basefriend-stake-source-draft.json','utf8'));
const same=(a,b)=>a?.toLowerCase()===b?.toLowerCase();
const stringify=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v);
const assert=(v,m)=>{if(!v)throw Error(m);};
const clients=['https://mainnet.base.org','https://base.publicnode.com'].map(url=>createPublicClient({chain:base,transport:http(url,{timeout:25000,retryCount:3,retryDelay:1000,fetchOptions:{headers:{'User-Agent':'ISLANDS-ReadOnly-Review/1.0'}}})}));
const pair=async fn=>{const [a,b]=await Promise.all(clients.map(fn));assert(stringify(a)===stringify(b),'Independent RPC disagreement');return a;};
const response=await fetch('https://islands-kappa.vercel.app/api/flexible-signer-status',{cache:'no-store',signal:AbortSignal.timeout(20000)});
assert(response.ok,'Production signer status unavailable');const identity=await response.json();assert(identity.ready===true&&same(identity.signer,signer)&&identity.scope==='public_identity_only'&&identity.mintActivation===false,'Production signer identity mismatch');
const hash='0x4638a2101709cf104112b5379f1e569f61a02679e7cb345adde66da2d43ea57a',adminAbi=parseAbi(['function setDiscountVerifier(address)','function entropy() view returns(address)','function entropyProvider() view returns(address)','function entropyCallbackGas() view returns(uint32)','function issuedCount() view returns(uint256)','function editionRegion(uint256) view returns(bytes32)','function randomEligible(uint256) view returns(bool)']);
const expectedInput=encodeFunctionData({abi:adminAbi,functionName:'setDiscountVerifier',args:[signer]});
const receipt=await pair(async c=>{assert(await c.getChainId()===8453,'Wrong chain');const [t,r]=await Promise.all([c.getTransaction({hash}),c.getTransactionReceipt({hash})]);assert(same(t.from,owner)&&same(t.to,collection)&&t.nonce===18437&&same(t.input,expectedInput)&&t.value===0n&&r.status==='success'&&same(t.blockHash,r.blockHash)&&same((await c.getBlock({blockNumber:r.blockNumber})).hash,r.blockHash),'Signer receipt mismatch');return {block:r.blockNumber,hash:r.blockHash};});
const tips=await Promise.all(clients.map(async c=>(await c.getBlock({blockTag:'finalized'})).number));const at=tips.reduce((a,b)=>a<b?a:b);
console.log('SIGNER_RECEIPT '+stringify({receipt,tips,finalized:at>=receipt.block}));assert(at>=receipt.block,'Signer receipt finality pending');
const blockHash=await pair(async c=>(await c.getBlock({blockNumber:at})).hash);
const read=(address,abi,functionName,args=[])=>pair(c=>c.readContract({address,abi,functionName,args,blockNumber:at}));
const cr=(n,a=[])=>read(collection,flexibleAbi,n,a);
for(const [address,expected] of [[collection,config.collectionCodeHash],[pool,config.poolCodeHash],[key,config.assets[0].codeHash],[source.contract,source.codeHash],[source.implementation,source.implementationCodeHash]]){
 const code=await pair(c=>c.getBytecode({address,blockNumber:at}));assert(code&&code!=='0x'&&same(keccak256(code),expected),'Runtime hash mismatch');
}
const implementationSlot=await pair(c=>c.getStorageAt({address:source.contract,slot:'0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc',blockNumber:at}));
assert(same('0x'+implementationSlot.slice(-40),source.implementation),'BaseFriend implementation changed');
const [actualOwner,actualSigner,version,open,random,pending,total,fee,payment]=await Promise.all([cr('owner'),cr('discountVerifier'),cr('verifierVersion'),cr('keyMintEnabled'),cr('randomMintEnabled'),cr('pendingDraws'),cr('availableInPool',['0x'+'00'.repeat(32)]),cr('entropyFee'),cr('payments',[key])]);
assert(same(actualOwner,owner)&&same(actualSigner,signer)&&version===2n&&!open&&!random&&pending===0n&&total===1008n&&fee>0n,'Closed launch state mismatch');
assert(payment[0]===true&&payment.slice(1).every((p,i)=>p===[350000n,600000n,1000000n][i]*10n**18n),'Payment config mismatch');
const expectedRegions={'Europe':310,'Africa':60,'Asia':210,'North America':130,'South America':24,'Oceania':124,'Arctic':28,'Antarctica':8,'North Atlantic':42,'South Atlantic':10,'Indian Ocean':32,'Pacific Ocean':30};
const regionRows=await pair(c=>c.multicall({contracts:Object.keys(expectedRegions).map(label=>({address:collection,abi:flexibleAbi,functionName:'availableInPool',args:[keccak256(stringToHex(label))]})),blockNumber:at,allowFailure:false,batchSize:0}));
assert(regionRows.every((v,i)=>v===BigInt(Object.values(expectedRegions)[i])),'Regional inventory mismatch');
const raw=readFileSync('unsigned-package/registration-batches.json');assert(createHash('sha256').update(raw).digest('hex')==='80311fc05c10faa8075dabb0604ae82bd7a34c299c18c542f7f6dadec3a0a21a','Registration package mismatch');
const slots=[];for(const b of JSON.parse(raw).batches){const payload=b.calldata.slice(10);for(const [i,id] of b.islands.entries()){const row=payload.slice(128+i*256,128+(i+1)*256);assert(BigInt('0x'+row.slice(0,64))===BigInt(id),'Island ID mismatch');for(const south of [false,true]){const editionId=String(id).padStart(6,'0')+(south?'-S':'-N'),uri='https://islands-kappa.vercel.app/nft/'+editionId+'.json';slots.push({id:BigInt(id)*2n-(south?0n:1n),uri,editionId,metadata:keccak256(stringToHex(uri)),image:'0x'+row.slice(south?192:128,south?256:192),region:'0x'+row.slice(64,128)});}}}
assert(slots.length===1008&&new Set(slots.map(x=>String(x.id))).size===1008,'Unexpected edition count');
for(let i=0;i<slots.length;i+=16){
 const chunk=slots.slice(i,i+16),calls=chunk.flatMap(x=>[['mintOffers',flexibleAbi],['editions',flexibleAbi],['editionRegion',adminAbi],['randomEligible',adminAbi]].map(([functionName,abi])=>({address:collection,abi,functionName,args:[x.id]})));
 const values=await pair(c=>c.multicall({contracts:calls,allowFailure:false,batchSize:0,blockNumber:at}));
 for(const [j,x] of chunk.entries()){const [offer,edition,region,eligible]=values.slice(j*4,j*4+4);assert(offer[0]&&offer[1]===x.uri&&same(edition[0],x.metadata)&&same(edition[1],x.image)&&same(region,x.region)&&eligible,'Canonical offer mismatch: '+x.editionId);}
 if(i%128===0)console.log('Canonical offers checked: '+Math.min(i+16,1008));
 await new Promise(resolve=>setTimeout(resolve,350));
}
const tiers=[0n,1n,5n,15n,30n,50n],prices=[];
for(let mode=0;mode<3;mode++){const basePrice=payment[mode+1];const row=await pair(c=>c.multicall({contracts:tiers.map(n=>({address:collection,abi:flexibleAbi,functionName:'priceForStake',args:[key,mode,n]})),allowFailure:false,batchSize:0,blockNumber:at}));assert(row.every((p,i)=>p===flexibleDiscountPrice(basePrice,tiers[i])),'Discount mismatch');prices.push(row);}
// Exercise the real browser snapshot path with the non-owner signer as a read-only
// account. Pin the browser-path rehearsal to the same common finalized block;
// live latest-head availability is not demonstrated by this test. A closed contract
// must reject every mint mode before any plan is built.
const zeroRegion='0x'+'00'.repeat(32);
const example=slots[0];
const selections=[{mode:'blind',region:zeroRegion},{mode:'regional',region:keccak256(stringToHex('Europe'))},{mode:'direct',tokenId:example.id,editionId:example.editionId}];
const closedChecks=[];
for(const selection of selections){
 for(const [index,client] of clients.entries()){
  const pinnedClient={getChainId:()=>client.getChainId(),getBlock:(args={})=>client.getBlock({...args,blockNumber:args.blockNumber??at}),getBytecode:args=>client.getBytecode(args),readContract:args=>client.readContract(args)};
  let rejected=false;try{await readFlexibleSnapshot(pinnedClient,{config,account:signer,selection,paymentToken:key});}catch(e){if(e.message!=='Mint is closed')throw e;rejected=true;}
  assert(rejected,'Browser did not reject closed '+selection.mode);
  // No value or signed customer quote is used. Closed guard must revert before settlement.
  const unsigned=encodeFlexibleMint({mode:selection.mode,paymentToken:key,recipient:signer,price:payment[selection.mode==='blind'?1:selection.mode==='regional'?2:3],tokenId:selection.tokenId,metadataHash:selection.mode==='direct'?example.metadata:undefined,region:selection.region,entropyFee:0n});
  let reverted=false;try{await client.call({account:signer,to:collection,data:unsigned.data,value:0n,blockNumber:at});}catch(e){
   let cause=e;while(cause){if(cause.name==='ExecutionRevertedError'||cause.name==='ContractFunctionRevertedError'||(typeof cause.details==='string'&&/execution reverted/i.test(cause.details))){reverted=true;break;}cause=cause.cause;}
   if(!reverted)throw e;
  }
  assert(reverted,'Closed contract did not revert '+selection.mode);
  closedChecks.push({mode:selection.mode,rpc:index+1,browser:'Mint is closed',unsignedCall:'reverted'});
 }
}
console.log('CLOSED_MINT_GUARDS '+stringify(closedChecks));
const previewEnv={VITE_ISLANDS_RELEASE_MODE:'live',VITE_ISLANDS_FLEXIBLE_REVIEW_ENABLED:'false',VITE_ISLANDS_FLEXIBLE_SECURITY_APPROVED:'false',VITE_ISLANDS_FLEXIBLE_TRANSACTIONS_ENABLED:'false',VITE_ISLANDS_FLEXIBLE_RECOVERY_APPROVED:'false',VITE_ISLANDS_KEY_CHECKOUT_ENABLED:'false',VITE_ISLANDS_FLEXIBLE_DEPLOYMENT_JSON:stringify(config)};
const serverEnv={ISLANDS_FLEXIBLE_QUOTE_ENABLED:'false',ISLANDS_FLEXIBLE_SECURITY_APPROVED:'false',ISLANDS_FLEXIBLE_DEPLOYMENT_JSON:stringify(config),ISLANDS_STAKE_SOURCE_JSON:stringify(source)};
assert(flexibleBrowserConfig(previewEnv)===null,'Browser gate not closed');let refused=false;try{readFlexibleLiveConfig({...serverEnv,VERCEL_ENV:'production'});}catch(e){refused=e.message==='Flexible quotes are closed';}assert(refused,'Server gate not closed');
assert(same(await pair(async c=>(await c.getBlock({blockNumber:at})).hash),blockHash),'Snapshot reorganized');
const report={status:'closed_checkout_readiness_only',block:at,blockHash,signerReceipt:receipt,signer,config,source,available:total,canonicalOffersChecked:slots.length,closedChecks,regions:expectedRegions,prices,entropyFeeWei:fee,previewEnv,serverEnv,securityApproved:false,transactionsEnabled:false,transactionSent:false,limitations:['No live paid mint or signed customer quote exercised.','Independent source, proxy, security and recovery review remains outstanding.','Draft environment values are deliberately disabled. No secret is included.']};
writeFileSync('closed-checkout-readiness.json',JSON.stringify(report,(_,v)=>typeof v==='bigint'?v.toString():v,2)+'\n');
console.log('CLOSED_CHECKOUT_REPORT '+stringify({block:at,signer,version,available:total,canonicalOffersChecked:slots.length,closedChecks,regions:expectedRegions,prices,entropyFeeWei:fee,securityApproved:false,transactionSent:false}));
