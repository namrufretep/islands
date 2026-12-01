import test from 'node:test';
import assert from 'node:assert/strict';
import {keccak256,parseAbi,verifyTypedData} from 'viem';
import {privateKeyToAccount} from 'viem/accounts';
import {readConfig,normalizeRequest,verifiedStake,buildQuote} from '../server/stake-verifier.js';
import {CREATOR_ADDRESS,KEY_ADDRESS,stakingQuoteTypedData,randomStakingQuoteTypedData} from './launch-config.js';
const payer='0x0000000000000000000000000000000000000001',collection='0x0000000000000000000000000000000000000002',contract='0x0000000000000000000000000000000000000003',code='0x6000',blockHash='0x'+'ab'.repeat(32),zero='0x'+'00'.repeat(32);
const signer=privateKeyToAccount('0x'+'11'.repeat(32)); // test fixture only, never funded
const raw={chainId:8453,creator:'namrufretep',reviewed:true,contract,codeHash:keccak256(code),abi:parseAbi(['function stakedFor(uint256 market,address wallet) view returns(uint256)'])[0],args:['42','$wallet'],unit:'whole-staked-creator-keys'};
const env={ISLANDS_STAKE_SOURCE_JSON:JSON.stringify(raw),ISLANDS_BASE_RPC_A:'https://rpc-a.example',ISLANDS_BASE_RPC_B:'https://rpc-b.example'};
const cfg=readConfig(env);
function client(count=30n,overrides={}){
 return {getChainId:async()=>8453,getBlockNumber:async()=>1010n,getBlock:async()=>({hash:blockHash,timestamp:1000n}),getBytecode:async()=>code,getStorageAt:async()=>zero,readContract:async({functionName,args})=>{
  if(functionName==='stakedFor'){assert.deepEqual(args,[42n,payer]);return count;}
  return {CREATOR:CREATOR_ADDRESS,KEY:KEY_ADDRESS,discountVerifier:signer.address,verifierVersion:2n,quoteNonces:7n,keyMintEnabled:true,randomMintEnabled:true,availableInPool:3n,mintOffers:[750000n*10n**18n,'https://islands-kappa.vercel.app/nft/000001-N.json']}[functionName];
 },...overrides};
}
test('source configuration fails closed without reviewed pinned market and two RPCs',()=>{assert.throws(()=>readConfig({}));assert.throws(()=>readConfig({...env,ISLANDS_BASE_RPC_B:env.ISLANDS_BASE_RPC_A}));assert.throws(()=>readConfig({...env,ISLANDS_STAKE_SOURCE_JSON:JSON.stringify({...raw,args:['$wallet','$wallet']})}));});
test('stake is read from two RPCs for exact market and wallet, not browser count',async()=>{const req=normalizeRequest({action:'preview',payer,stakedKeys:999999});assert.equal(req.stakedKeys,undefined);const s=await verifiedStake([client(),client()],cfg,payer,{now:1010n});assert.equal(s.stakedKeys,30n);assert.equal(s.stakeBlock,1000n);});
test('RPC disagreement, stale data and code changes fail closed',async()=>{for(const other of [client(31n),client(30n,{getChainId:async()=>1}),client(30n,{getBytecode:async()=> '0x6001'}),client(30n,{getStorageAt:async()=>blockHash}),client(30n,{getBlock:async()=>({hash:zero,timestamp:1000n})})])await assert.rejects(verifiedStake([client(),other],cfg,payer,{now:1010n}));await assert.rejects(verifiedStake([client(),client()],cfg,payer,{now:2000n}));});
test('all mint modes use signed payer-bound and collection-bound quote with verified count',async()=>{const clients=[client(),client()],stake=await verifiedStake(clients,cfg,payer,{now:1010n});for(const [mode,price] of [['blind',200000n],['regional',400000n],['direct',600000n]]){const request=normalizeRequest({action:'quote',payer,mode,region:blockHash,tokenId:'1',stakedKeys:1000});const q=await buildQuote({clients,collection,signer,request,stake,now:1010n});assert.equal(q.price,String(price*10n**18n));assert.equal(q.quote.stakedKeys,'30');assert.equal(q.quote.nonce,'7');assert.equal(q.quote.deadline,'1100');const message=Object.fromEntries(Object.entries(q.quote).map(([k,v])=>[/^\d+$/.test(v)?k:k,/^\d+$/.test(v)?BigInt(v):v]));const typed=mode==='direct'?stakingQuoteTypedData(collection,message):randomStakingQuoteTypedData(collection,message);assert.equal(await verifyTypedData({...typed,address:signer.address,signature:q.signature}),true);}});
