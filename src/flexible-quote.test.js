import test from 'node:test';
import assert from 'node:assert/strict';
import {keccak256,stringToHex,decodeFunctionData,verifyTypedData} from 'viem';
import {privateKeyToAccount} from 'viem/accounts';
import {normalizeFlexibleQuote,buildFlexibleQuote} from '../server/flexible-quote.js';
import {normalizeRequest,readFlexibleLiveConfig,evaluateRequest} from '../server/stake-verifier.js';
import {flexibleAbi,flexibleTypedData,encodeFlexibleMint} from './flexible-checkout.js';
import {CREATOR_ADDRESS,KEY_ADDRESS} from './launch-config.js';
const collection='0x'+'12'.repeat(20),pool='0x'+'34'.repeat(20),payer='0x'+'56'.repeat(20),token='0x'+'78'.repeat(20);
const code='0x6000',codeHash=keccak256(code),blockHash='0x'+'ab'.repeat(32),uri='https://islands-kappa.vercel.app/nft/000001-N.json';
const signer=privateKeyToAccount('0x'+'00'.repeat(31)+'01');
const config={collection,pool,collectionCodeHash:codeHash,poolCodeHash:codeHash,assets:[{address:token,codeHash,decimals:6,reviewed:true}]};
const stake={stakeBlock:1000n,stakeBlockHash:blockHash,stakedKeys:50n};
const request=normalizeFlexibleQuote({action:'quote',payer,paymentToken:token,mode:'direct',tokenId:'1'});
function client(overrides={}){
 const values={owner:CREATOR_ADDRESS,CREATOR:CREATOR_ADDRESS,KEY:KEY_ADDRESS,rewardPool:pool,discountVerifier:signer.address,verifierVersion:3n,quoteNonces:0n,keyMintEnabled:true,collection,creator:CREATOR_ADDRESS,contribution:15n,decimals:6,mintOffers:[true,uri],editions:[keccak256(stringToHex(uri)),blockHash],randomMintEnabled:true,availableInPool:100n,pendingDrawForPayer:0n,...overrides};
 return {getChainId:async()=>8453,getBlock:async()=>({hash:blockHash,timestamp:1000n}),getBytecode:async()=>code,readContract:async({functionName,args})=>functionName==='priceForStake'?(args[2]===0n?1000000n:750000n):values[functionName]};
}
const args={config,signer,request,stake,now:1001n};
test('currency-bound dynamic quote uses verified price and domain',async()=>{
 const p=await buildFlexibleQuote({...args,clients:[client(),client()]});
 assert.equal(p.price,'750000');assert.equal(p.quote.basePrice,'1000000');assert.equal(p.quote.paymentToken.toLowerCase(),token);
 const message=Object.fromEntries(Object.entries(p.quote).map(([k,v])=>[/^\d+$/.test(v)?k:k,/^\d+$/.test(v)?BigInt(v):v]));
 const typed=flexibleTypedData(collection,'direct',message);
 assert.equal(await verifyTypedData({...typed,address:signer.address,signature:p.signature}),true);
 const call=encodeFlexibleMint({mode:'direct',paymentToken:token,recipient:payer,price:750000n,tokenId:1n,metadataHash:message.metadataHash,quote:message,signature:p.signature});
 assert.equal(decodeFunctionData({abi:flexibleAbi,data:call.data}).functionName,'mintWithStakingQuote');
 assert.throws(()=>encodeFlexibleMint({mode:'direct',paymentToken:KEY_ADDRESS,recipient:payer,price:750000n,tokenId:1n,metadataHash:message.metadataHash,quote:message,signature:p.signature}));
});
test('reject RPC disagreement, unknown asset and stale metadata',async()=>{
 await assert.rejects(buildFlexibleQuote({...args,clients:[client(),client({verifierVersion:4n})]}),/disagreement/);
 await assert.rejects(buildFlexibleQuote({...args,config:{...config,assets:[]},clients:[client(),client()]}),/not reviewed/);
 await assert.rejects(buildFlexibleQuote({...args,clients:[client({editions:[blockHash,blockHash]}),client({editions:[blockHash,blockHash]})]}),/metadata changed/);
});
test('random quote retains selected payment asset',async()=>{
 const req=normalizeFlexibleQuote({action:'quote',payer,paymentToken:token,mode:'blind'});
 const p=await buildFlexibleQuote({...args,request:req,clients:[client(),client()]});
 assert.equal(p.quote.region,'0x'+'00'.repeat(32));assert.equal(p.price,'750000');
});

test('live v2 route stays closed by default, on preview, or without security approval',async()=>{
 const body={action:'flexible-quote',payer,paymentToken:KEY_ADDRESS,mode:'direct',tokenId:'1'};
 assert.equal(normalizeRequest(body).action,'flexible-quote');
 assert.equal(normalizeRequest(body).paymentToken.toLowerCase(),KEY_ADDRESS);
 assert.equal(normalizeRequest({...body,action:'quote'}).action,'quote');
 assert.throws(()=>normalizeRequest({...body,paymentToken:undefined}));
 for(const env of [{},{VERCEL_ENV:'preview',ISLANDS_FLEXIBLE_QUOTE_ENABLED:'true',ISLANDS_FLEXIBLE_SECURITY_APPROVED:'true'},{VERCEL_ENV:'production',ISLANDS_FLEXIBLE_QUOTE_ENABLED:'true'}]){
  await assert.rejects(evaluateRequest(body,env),/closed/);
 }
});
test('v2 configuration requires reviewed deployment, unique token set and dedicated signer',()=>{
 const deployment={chainId:8453,reviewed:true,...config,assets:[{address:KEY_ADDRESS,codeHash,decimals:18,reviewed:true},...config.assets]};
 const env={VERCEL_ENV:'production',ISLANDS_FLEXIBLE_QUOTE_ENABLED:'true',ISLANDS_FLEXIBLE_SECURITY_APPROVED:'true',ISLANDS_FLEXIBLE_DEPLOYMENT_JSON:JSON.stringify(deployment),ISLANDS_FLEXIBLE_SIGNER_PRIVATE_KEY:'0x'+'00'.repeat(31)+'01'};
 assert.equal(readFlexibleLiveConfig(env).signer.address,signer.address);
 assert.equal(readFlexibleLiveConfig(env).config.assets.length,2);
 assert.throws(()=>readFlexibleLiveConfig({...env,ISLANDS_FLEXIBLE_SIGNER_PRIVATE_KEY:undefined,ISLANDS_STAKE_SIGNER_PRIVATE_KEY:env.ISLANDS_FLEXIBLE_SIGNER_PRIVATE_KEY}),/not configured/);
 for(const assets of [[],[deployment.assets[1]],[deployment.assets[0],deployment.assets[0]],[{...deployment.assets[0],reviewed:false}],[{...deployment.assets[0],decimals:6}],[{...deployment.assets[0],address:pool}]]){
  assert.throws(()=>readFlexibleLiveConfig({...env,ISLANDS_FLEXIBLE_DEPLOYMENT_JSON:JSON.stringify({...deployment,assets})}));
 }
 assert.throws(()=>readFlexibleLiveConfig({...env,ISLANDS_FLEXIBLE_DEPLOYMENT_JSON:JSON.stringify({...deployment,reviewed:false})}));
});
