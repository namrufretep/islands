import test from 'node:test';
import assert from 'node:assert/strict';
import {keccak256,parseAbi,verifyTypedData} from 'viem';
import {privateKeyToAccount} from 'viem/accounts';
import {readConfig,normalizeRequest,verifiedStake,buildQuote,BASEFRIEND_MARKET,discoverStakeMarkets,readStakeBatch} from '../server/stake-verifier.js';
import {CREATOR_ADDRESS,KEY_ADDRESS,stakingQuoteTypedData,randomStakingQuoteTypedData} from './launch-config.js';
const payer='0x0000000000000000000000000000000000000001',collection='0x0000000000000000000000000000000000000002',contract=BASEFRIEND_MARKET,code='0x6000',blockHash='0x'+'ab'.repeat(32),zero='0x'+'00'.repeat(32);
const signer=privateKeyToAccount('0x'+'11'.repeat(32)); // test fixture only, never funded
const raw={chainId:8453,scope:'all-basefriend-markets',reviewed:true,contract,codeHash:keccak256(code),unit:'whole-staked-basefriend-keys'};
const env={ISLANDS_STAKE_SOURCE_JSON:JSON.stringify(raw),ISLANDS_BASE_RPC_A:'https://rpc-a.example',ISLANDS_BASE_RPC_B:'https://rpc-b.example'};
const cfg=readConfig(env);
const marketIds=[163n,164n,165n];
const mixedMarketIds=[163n,164n,900n,165n,901n];
function client(count=30n,overrides={}){
 const c={getChainId:async()=>8453,getBlockNumber:async()=>1010n,getBlock:async()=>({hash:blockHash,timestamp:1000n}),getBytecode:async()=>code,getStorageAt:async()=>zero,readContract:async({functionName,args})=>{
  if(functionName==='stakePosition'){assert.equal(args[1],payer);assert.ok(mixedMarketIds.includes(args[0]));return [args[0]===163n?5n:args[0]===164n?10n:args[0]===900n?12n:args[0]===901n?8n:count-15n,0n,0n,0n,0n];}
  return {CREATOR:CREATOR_ADDRESS,KEY:KEY_ADDRESS,discountVerifier:signer.address,verifierVersion:2n,quoteNonces:7n,keyMintEnabled:true,randomMintEnabled:true,availableInPool:3n,mintOffers:[750000n*10n**18n,'https://islands-kappa.vercel.app/nft/000001-N.json']}[functionName];
 },...overrides};
 c.multicall=overrides.multicall|| (async({contracts})=>Promise.all(contracts.map(x=>c.readContract(x))));return c;
}
test('source configuration fails closed without reviewed pinned market and two RPCs',()=>{assert.throws(()=>readConfig({}));assert.throws(()=>readConfig({...env,ISLANDS_BASE_RPC_B:env.ISLANDS_BASE_RPC_A}));assert.throws(()=>readConfig({...env,ISLANDS_STAKE_SOURCE_JSON:JSON.stringify({...raw,tokenId:'164'})}));});
test('stake is read from two RPCs for exact market and wallet, not browser count',async()=>{const req=normalizeRequest({action:'preview',payer,stakedKeys:999999});assert.equal(req.stakedKeys,undefined);const s=await verifiedStake([client(),client()],cfg,payer,{marketIds,now:1010n});assert.equal(s.stakedKeys,30n);assert.equal(s.stakeBlock,1000n);});
test('RPC disagreement, stale data and code changes fail closed',async()=>{for(const other of [client(31n),client(30n,{getChainId:async()=>1}),client(30n,{getBytecode:async()=> '0x6001'}),client(30n,{getStorageAt:async()=>blockHash}),client(30n,{getBlock:async()=>({hash:zero,timestamp:1000n})})])await assert.rejects(verifiedStake([client(),other],cfg,payer,{marketIds,now:1010n}));await assert.rejects(verifiedStake([client(),client()],cfg,payer,{marketIds,now:2000n}));});
test('all mint modes use signed payer-bound and collection-bound quote with verified count',async()=>{const clients=[client(),client()],stake=await verifiedStake(clients,cfg,payer,{marketIds,now:1010n});for(const [mode,price] of [['blind',200000n],['regional',400000n],['direct',600000n]]){const request=normalizeRequest({action:'quote',payer,mode,region:blockHash,tokenId:'1',stakedKeys:1000});const q=await buildQuote({clients,collection,collectionCodeHash:keccak256(code),signer,request,stake,now:1010n});assert.equal(q.price,String(price*10n**18n));assert.equal(q.quote.stakedKeys,'30');assert.equal(q.quote.nonce,'7');assert.equal(q.quote.deadline,'1100');const message=Object.fromEntries(Object.entries(q.quote).map(([k,v])=>[/^\d+$/.test(v)?k:k,/^\d+$/.test(v)?BigInt(v):v]));const typed=mode==='direct'?stakingQuoteTypedData(collection,message):randomStakingQuoteTypedData(collection,message);assert.equal(await verifyTypedData({...typed,address:signer.address,signature:q.signature}),true);}});

test('all pages, creator and club stakes counted once, indexed stake amounts ignored',async()=>{const ids=await discoverStakeMarkets(async cursor=>cursor?{items:[{tokenId:'163',type:'creator',stakedKeys:'9999'},{tokenId:'165',type:'creator'},{tokenId:'901',type:'channel'}],nextCursor:null}:{items:[{tokenId:'163',type:'creator'},{tokenId:'164',type:'creator'},{tokenId:'900',type:'club'}],nextCursor:'page2'});assert.deepEqual(ids,mixedMarketIds);const clients=[client(),client()];const s=await verifiedStake(clients,cfg,payer,{marketIds:[...ids,163n,900n],now:1010n});assert.equal(s.stakedKeys,50n);assert.equal(s.marketsChecked,5);const q=await buildQuote({clients,collection,collectionCodeHash:keccak256(code),signer,request:normalizeRequest({action:'quote',payer,mode:'blind'}),stake:s,now:1010n});assert.equal(q.price,String(187500n*10n**18n));});
test('failed pagination and conflicting types fail closed',async()=>{await assert.rejects(discoverStakeMarkets(async c=>{if(c)throw Error('network');return {items:[],nextCursor:'next'};}));await assert.rejects(discoverStakeMarkets(async()=>({items:[{tokenId:'163',type:'creator'},{tokenId:'163',type:'club'}]})));await assert.rejects(discoverStakeMarkets(async()=>({items:[{type:'creator'}]})));await assert.rejects(discoverStakeMarkets(async()=>({items:[],nextCursor:'repeat'})));await assert.rejects(verifiedStake([client(),client()],cfg,payer,{now:1010n}));});

test('stake batches use one multicall per provider, reject incomplete or malformed results',async()=>{let calls=0;const good=client(30n,{multicall:async({contracts,blockNumber,allowFailure,batchSize})=>{calls++;assert.equal(blockNumber,1000n);assert.equal(allowFailure,false);assert.equal(batchSize,0);assert.deepEqual(contracts.map(c=>c.args[0]),marketIds);return [[5n,0n,0n,0n,0n],[10n,0n,0n,0n,0n],[15n,0n,0n,0n,0n]];}});assert.equal((await verifiedStake([good,good],cfg,payer,{marketIds,now:1010n})).stakedKeys,30n);assert.equal(calls,2);await assert.rejects(readStakeBatch({multicall:async()=>[]},cfg,marketIds,payer,1000n));await assert.rejects(readStakeBatch({multicall:async()=>[[1n,2n,0n,0n,0n]]},cfg,[163n],payer,1000n));});

test('quote signing rejects missing or changed collection runtime hash',async()=>{const clients=[client(),client()],stake=await verifiedStake(clients,cfg,payer,{marketIds,now:1010n});const request=normalizeRequest({action:'quote',payer,mode:'blind'});const args={clients,collection,signer,request,stake,now:1010n};await assert.rejects(buildQuote(args),/runtime hash required/);await assert.rejects(buildQuote({...args,collectionCodeHash:keccak256('0x6001')}),/runtime code mismatch/);});

test('owner stake configuration pins the actual proxy and implementation without marking reviewed',async()=>{
 const {OWNER_STAKE_PIN}=await import('./flexible-owner-release.js');
 const own={...env,ISLANDS_STAKE_SOURCE_JSON:JSON.stringify(OWNER_STAKE_PIN)};
 assert.throws(()=>readConfig(own));
 assert.equal(readConfig(own,{ownerMode:true}).implementation.toLowerCase(),OWNER_STAKE_PIN.implementation);
 for(const edit of [{reviewed:true},{implementation:contract},{codeHash:keccak256(code)},{tokenId:'163'}])assert.throws(()=>readConfig({...own,ISLANDS_STAKE_SOURCE_JSON:JSON.stringify({...OWNER_STAKE_PIN,...edit})},{ownerMode:true}));
});

test('owner preview reads pinned deployment even when closed without signer and rejects wrong deployment',async()=>{
 const {readOwnerPreviewConfig}=await import('../server/stake-verifier.js');
 const {OWNER_RELEASE_PIN:p,OWNER_DIRECT_EVIDENCE}=await import('./flexible-owner-release.js');
 const raw={chainId:p.chainId,collection:p.collection,pool:p.pool,collectionCodeHash:p.collectionCodeHash,poolCodeHash:p.poolCodeHash,assets:[{...p.asset,reviewed:false}],reviewed:false,ownerAuthorization:{mode:'owner-operated-v1',stage:'all-modes',externalAudit:false,evidence:OWNER_DIRECT_EVIDENCE}};
 const env={VERCEL_ENV:'production',ISLANDS_FLEXIBLE_SECURITY_APPROVED:'false',ISLANDS_FLEXIBLE_OWNER_QUOTES_ENABLED:'true',ISLANDS_FLEXIBLE_DEPLOYMENT_JSON:JSON.stringify(raw)};
 assert.equal(readOwnerPreviewConfig(env).authorization,'owner-operated-all-modes');assert.equal(readOwnerPreviewConfig({...env,VERCEL_ENV:'preview'}),null);assert.throws(()=>readOwnerPreviewConfig({...env,ISLANDS_FLEXIBLE_DEPLOYMENT_JSON:JSON.stringify({...raw,collection:p.pool})}));
});
