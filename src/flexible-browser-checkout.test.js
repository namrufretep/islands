import test from 'node:test';
import assert from 'node:assert/strict';
import {keccak256,stringToHex,decodeFunctionData} from 'viem';
import {privateKeyToAccount} from 'viem/accounts';
import {CREATOR_ADDRESS,KEY_ADDRESS} from './launch-config.js';
import {flexibleAbi,flexibleTypedData} from './flexible-checkout.js';
import {flexibleBrowserConfig,readFlexibleSnapshot,validateFlexibleBrowserQuote,planFlexibleCheckout,flexibleTokenAbi} from './flexible-browser-checkout.js';

const collection='0x'+'12'.repeat(20),pool='0x'+'34'.repeat(20),account='0x'+'56'.repeat(20),token='0x'+'78'.repeat(20);
const code='0x6000',codeHash=keccak256(code),blockHash='0x'+'ab'.repeat(32),uri='https://islands-kappa.vercel.app/nft/000001-N.json',metadataHash=keccak256(stringToHex(uri));
const signer=privateKeyToAccount('0x'+'00'.repeat(31)+'01');
const asset={address:token,label:'TEST',decimals:6,codeHash,reviewed:true};
const config={chainId:8453,reviewed:true,collection,pool,collectionCodeHash:codeHash,poolCodeHash:codeHash,assets:[{address:KEY_ADDRESS,label:'$KEY',decimals:18,codeHash,reviewed:true},asset]};
const selection={mode:'direct',tokenId:1n,editionId:'000001-N'};
const request={config,account,selection,paymentToken:token};
function client(overrides={}){
 const values={owner:CREATOR_ADDRESS,CREATOR:CREATOR_ADDRESS,KEY:KEY_ADDRESS,rewardPool:pool,keyMintEnabled:true,collection,creator:CREATOR_ADDRESS,contribution:15n,pendingDraws:0n,admissionClosesAt:0n,decimals:6,payments:[true,350000n,600000n,1000000n],discountVerifier:signer.address,verifierVersion:3n,quoteNonces:0n,balanceOf:2000000n,allowance:0n,priceForStake:1000000n,mintOffers:[true,uri],editions:[metadataHash,blockHash],...overrides};
 return {getChainId:async()=>8453,getBlock:async()=>({number:1000n,hash:blockHash,timestamp:1000n}),getBytecode:async()=>code,readContract:async({functionName,blockNumber})=>{assert.equal(blockNumber,1000n);return values[functionName];}};
}
const env={VITE_ISLANDS_RELEASE_MODE:'live',VITE_ISLANDS_FLEXIBLE_REVIEW_ENABLED:'true',VITE_ISLANDS_FLEXIBLE_SECURITY_APPROVED:'true',VITE_ISLANDS_FLEXIBLE_DEPLOYMENT_JSON:JSON.stringify(config)};
test('review stays hidden without explicit live approval and conflicts with legacy checkout',()=>{
 assert.equal(flexibleBrowserConfig({}),null);assert.equal(flexibleBrowserConfig({...env,VITE_ISLANDS_SECURITY_APPROVED:'false',VITE_ISLANDS_FLEXIBLE_SECURITY_APPROVED:'false'}),null);
 assert.equal(flexibleBrowserConfig({...env,VITE_ISLANDS_KEY_CHECKOUT_ENABLED:'true'}),null);assert.equal(flexibleBrowserConfig({...env,VITE_ISLANDS_RELEASE_MODE:'preview'}),null);assert.equal(flexibleBrowserConfig(env).assets.length,2);
});
test('reads actual selected token price and rejects closed or changed state',async()=>{
 const s=await readFlexibleSnapshot(client(),request);assert.equal(s.basePrice,1000000n);
 const changed=await readFlexibleSnapshot(client({priceForStake:1200000n,payments:[true,350000n,600000n,1200000n]}),request);assert.equal(changed.basePrice,1200000n);
 await assert.rejects(readFlexibleSnapshot(client({keyMintEnabled:false}),request),/closed/);
 await assert.rejects(readFlexibleSnapshot(client({decimals:18}),request),/mismatch/);
 await assert.rejects(readFlexibleSnapshot(client({mintOffers:[false,uri]}),request),/unavailable/);
 await assert.rejects(readFlexibleSnapshot(client(),{...request,paymentToken:pool}),/Unknown/);
});
test('exact approval, zero reset, then direct mint; no unlimited approval',async()=>{
 const s=await readFlexibleSnapshot(client(),request);
 for(const [allowance,action,amount] of [[0n,'approve',1000000n],[1n,'reset',0n],[2000000n,'reset',0n]]){
  const p=planFlexibleCheckout({...s,allowance});assert.equal(p.action,action);assert.equal(p.to,token);
  assert.deepEqual(decodeFunctionData({abi:flexibleTokenAbi,data:p.data}).args.map(x=>typeof x==='string'?x.toLowerCase():x),[collection,amount]);
 }
 const p=planFlexibleCheckout({...s,allowance:1000000n});assert.equal(p.action,'mint');assert.equal(p.to,collection);
 const decoded=decodeFunctionData({abi:flexibleAbi,data:p.data});assert.equal(decoded.functionName,'mintWithToken');assert.equal(decoded.args[1].toLowerCase(),token);assert.equal(decoded.args[2],1000000n);
 assert.throws(()=>planFlexibleCheckout({...s,balance:1n}),/Insufficient/);
});
test('currency-bound quote signature and exact discounted mint plan',async()=>{
 const s=await readFlexibleSnapshot(client(),request);
 const message={payer:account,recipient:account,paymentToken:token,tokenId:1n,metadataHash,basePrice:1000000n,stakedKeys:50n,stakeBlock:990n,issuedAt:990n,deadline:1080n,nonce:0n,verifierVersion:3n};
 const signature=await signer.signTypedData(flexibleTypedData(collection,'direct',message));
 const quote=JSON.parse(JSON.stringify(message,(_,v)=>typeof v==='bigint'?String(v):v));
 const payload={mode:'direct',chainId:8453,verifyingContract:collection,quote,signature,price:'750000'};
 const signed=await validateFlexibleBrowserQuote(payload,s);assert.equal(signed.price,750000n);
 const p=planFlexibleCheckout({...s,allowance:750000n},signed);assert.equal(decodeFunctionData({abi:flexibleAbi,data:p.data}).functionName,'mintWithStakingQuote');
 await assert.rejects(validateFlexibleBrowserQuote({...payload,quote:{...quote,paymentToken:KEY_ADDRESS}},s),/identity/);
 await assert.rejects(validateFlexibleBrowserQuote(payload,{...s,basePrice:1200000n}),/changed/);
 await assert.rejects(validateFlexibleBrowserQuote(payload,{...s,now:1080n}),/Stale/);
 await assert.rejects(validateFlexibleBrowserQuote({...payload,price:'1'},s),/signature or price/);
});
test('random request includes chosen token and exact entropy fee',async()=>{
 const region='0x'+'00'.repeat(32),s=await readFlexibleSnapshot(client({priceForStake:350000n,randomMintEnabled:true,availableInPool:10n,pendingDrawForPayer:0n,entropyFee:5n}),{...request,selection:{mode:'blind',region}});
 const p=planFlexibleCheckout({...s,allowance:350000n});assert.equal(p.value,5n);
 const d=decodeFunctionData({abi:flexibleAbi,data:p.data});assert.equal(d.functionName,'requestRandomMint');assert.equal(d.args[0].toLowerCase(),token);assert.equal(d.args[3],350000n);
});

test('regional requests reject exhausted or locked pools even with listed editions',async()=>{
 const selection={mode:'regional',region:keccak256(stringToHex('Europe'))};
 const state={priceForStake:600000n,randomMintEnabled:true,availableInPool:3n,pendingDrawForPayer:0n,entropyFee:5n,pendingDraws:1n,admissionClosesAt:1100n};
 const req={...request,selection};
 assert.equal((await readFlexibleSnapshot(client(state),req)).basePrice,600000n);
 for(const change of [{availableInPool:1n},{pendingDraws:16n},{admissionClosesAt:1000n},{randomMintEnabled:false},{pendingDrawForPayer:2n}])await assert.rejects(readFlexibleSnapshot(client({...state,...change}),req),/unavailable/);
});
