import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeFunctionData,encodeEventTopics,encodeAbiParameters,zeroAddress,keccak256} from 'viem';
import {OWNER_RELEASE_PIN as p,OWNER_DIRECT_EVIDENCE,ownerAllModesConfig} from './flexible-owner-release.js';
import {CREATOR_ADDRESS} from './launch-config.js';
import {usdcOwnerConfig} from './usdc-payment.js';
import {creatorMintAbi,creatorMintAllowed,creatorMintPlan,verifyCreatorMintReceipt,legacyCreatorRecoveryRecord,isCreatorPendingRecord,matchCreatorPendingTransaction,identifyHashlessCreatorIntent} from './creator-mint.js';
const config=ownerAllModesConfig({chainId:p.chainId,collection:p.collection,pool:p.pool,collectionCodeHash:p.collectionCodeHash,poolCodeHash:p.poolCodeHash,assets:[{...p.asset,reviewed:false}],reviewed:false,ownerAuthorization:{mode:'owner-operated-v1',stage:'all-modes',externalAudit:false,evidence:OWNER_DIRECT_EVIDENCE}});
test('creator mint binds canonical edition and only issues to pinned owner with zero value',()=>{
 assert.equal(creatorMintAllowed(config,CREATOR_ADDRESS),true);
 const usdc=usdcOwnerConfig(config);
 assert.equal(creatorMintAllowed(usdc,CREATOR_ADDRESS),true);
 assert.equal(creatorMintAllowed({...usdc,assets:[usdc.assets[0],{...usdc.assets[1],address:p.signer}]},CREATOR_ADDRESS),false);
 assert.equal(creatorMintAllowed({...usdc,assets:[...usdc.assets,p.asset]},CREATOR_ADDRESS),false);
 assert.deepEqual(creatorMintPlan(usdc,CREATOR_ADDRESS,'000001-N'),creatorMintPlan(config,CREATOR_ADDRESS,'000001-N'));
 assert.equal(creatorMintAllowed(config,p.signer),false);
 assert.equal(creatorMintAllowed({...config,collection:p.pool},CREATOR_ADDRESS),false);
 assert.equal(creatorMintAllowed({...config,ownerAllModes:false},CREATOR_ADDRESS),false);
 assert.throws(()=>creatorMintPlan(config,p.signer,'000001-N'),/owner wallet/);
 assert.throws(()=>creatorMintPlan(config,CREATOR_ADDRESS,'000000-S'));
 for(const [id,n] of [['000001-N',1n],['000001-S',2n]]){
  const plan=creatorMintPlan(config,CREATOR_ADDRESS,id);
  assert.equal(plan.value,0n);assert.equal(plan.to,p.collection);
  const d=decodeFunctionData({abi:creatorMintAbi,data:plan.data});assert.equal(d.functionName,'issue');
  assert.equal(d.args[0].toLowerCase(),CREATOR_ADDRESS);assert.equal(d.args[1],n);assert.equal(d.args[2],'https://islands-kappa.vercel.app/nft/'+id+'.json');
 }
});
test('unpaid mint receipt must contain matching ERC721 transfer and no PaidMint event',()=>{
 const plan=creatorMintPlan(config,CREATOR_ADDRESS,'000001-N');
 const transfer={address:p.collection,topics:encodeEventTopics({abi:creatorMintAbi,eventName:'Transfer',args:{from:zeroAddress,to:CREATOR_ADDRESS,tokenId:1n}}),data:'0x'};
 const receipt={status:'success',from:CREATOR_ADDRESS,to:p.collection,logs:[transfer]};
 assert.doesNotThrow(()=>verifyCreatorMintReceipt(receipt,plan));
 assert.throws(()=>verifyCreatorMintReceipt({...receipt,logs:[]},plan));
 assert.throws(()=>verifyCreatorMintReceipt({...receipt,from:p.signer},plan));
 assert.throws(()=>verifyCreatorMintReceipt(receipt,{...plan,tokenId:2n}));
 const paid={address:p.collection,topics:encodeEventTopics({abi:creatorMintAbi,eventName:'PaidMint',args:{tokenId:1n,payer:CREATOR_ADDRESS,recipient:CREATOR_ADDRESS}}),data:encodeAbiParameters([{type:'address'},{type:'uint256'},{type:'address'}],[p.asset.address,1n,CREATOR_ADDRESS])};
 assert.throws(()=>verifyCreatorMintReceipt({...receipt,logs:[transfer,paid]},plan));
});

test('legacy recovery only matches the original no-hash creator submission',()=>{
 const plan=creatorMintPlan(config,CREATOR_ADDRESS,'000001-S');
 const record={state:'unknown',to:plan.to,dataHash:keccak256(plan.data),value:'0',action:'creator-mint'};
 const check=(r,account=CREATOR_ADDRESS)=>legacyCreatorRecoveryRecord(config,account,JSON.stringify(r));
 assert.equal(check(record),true);
 assert.equal(check({...record,hash:'0x'+'ab'.repeat(32)}),false);
 assert.equal(check({...record,state:'submitted'}),false);
 assert.equal(check({...record,action:'mint'}),false);
 assert.equal(check({...record,dataHash:keccak256(creatorMintPlan(config,CREATOR_ADDRESS,'000001-N').data)}),false);
 assert.equal(check(record,p.signer),false);
});

test('creator recovery matches only the exact pending transaction and canonical issuance',()=>{
 const p=creatorMintPlan(config,CREATOR_ADDRESS,'000001-N'),h='0x'+'ab'.repeat(32),other='0x'+'cd'.repeat(32);
 const raw=JSON.stringify({state:'unknown',to:p.to,dataHash:keccak256(p.data),value:'0',action:'creator-mint'});
 const tx={hash:h,from:CREATOR_ADDRESS,to:p.to,input:p.data,value:0n};
 assert.equal(isCreatorPendingRecord(config,CREATOR_ADDRESS,raw),true);
 assert.equal(matchCreatorPendingTransaction(config,CREATOR_ADDRESS,raw,h,tx).tokenId,1n);
 assert.throws(()=>matchCreatorPendingTransaction(config,CREATOR_ADDRESS,raw,h,{...tx,input:creatorMintPlan(config,CREATOR_ADDRESS,'000001-S').data}));
 assert.throws(()=>matchCreatorPendingTransaction(config,CREATOR_ADDRESS,raw,h,{...tx,from:other}));
 assert.throws(()=>matchCreatorPendingTransaction(config,CREATOR_ADDRESS,JSON.stringify({...JSON.parse(raw),state:'submitted',hash:other}),h,tx));
 assert.equal(isCreatorPendingRecord(config,CREATOR_ADDRESS,JSON.stringify({...JSON.parse(raw),action:'mint'})),false);
});

test('hashless recovery identifies any exact known edition without accepting other actions or hash-bearing records',()=>{
 const id='000076-N',plan=creatorMintPlan(config,CREATOR_ADDRESS,id),ids=['000001-S',id];
 const record={state:'unknown',to:plan.to,dataHash:keccak256(plan.data),value:'0',action:'creator-mint'};
 const identify=(r,list=ids,account=CREATOR_ADDRESS)=>identifyHashlessCreatorIntent(config,account,JSON.stringify(r),list);
 assert.equal(identify(record).plan.editionId,id);
 assert.equal(identify(record,['000001-S']),null);
 assert.equal(identify({...record,action:'mint'}),null);
 assert.equal(identify({...record,hash:'0x'+'ab'.repeat(32)}),null);
 assert.equal(identify(record,ids,p.signer),null);
 const checkpoint={block:'66189300',hash:'0x'+'ab'.repeat(32),nonce:18438};
 assert.equal(identify({...record,editionId:id,checkpoint}).checkpoint.nonce,18438);
 assert.equal(identify({...record,editionId:'000001-S',checkpoint}),null);
 assert.equal(identify({...record,editionId:id,checkpoint:{...checkpoint,nonce:-1}}),null);
});
