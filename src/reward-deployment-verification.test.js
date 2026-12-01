import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {keccak256,encodeAbiParameters} from 'viem';
import {verifyRuntimeTemplate,verifyClosedRewardDeployment} from '../server/reward-deployment-verification.js';
import {CREATOR_ADDRESS,KEY_ADDRESS,ROYALTY_RECIPIENT,MODE_KEY_PRICES} from './launch-config.js';
const a=n=>'0x'+n.toString(16).padStart(40,'0'),h=n=>'0x'+n.toString(16).padStart(64,'0');
const sha=x=>createHash('sha256').update(Buffer.from(x.slice(2),'hex')).digest('hex');
const template='0x60'+'00'.repeat(32)+'61'+'00'.repeat(32)+'00';
const runtime='0x60'+'ab'.repeat(32)+'61'+'ab'.repeat(32)+'00';
const artifact={runtimeTemplate:template,runtimeTemplateSha256:sha(template),runtimeBytes:67,immutableReferences:{a:[{start:1,length:32},{start:34,length:32}]}};
test('runtime template checks every nonimmutable byte and repeated immutable values',()=>{
 assert.equal(verifyRuntimeTemplate(runtime,artifact),keccak256(runtime));
 assert.throws(()=>verifyRuntimeTemplate(runtime.replace('61','62'),artifact));
 assert.throws(()=>verifyRuntimeTemplate('0x60'+'ab'.repeat(32)+'61'+'cd'.repeat(32)+'00',artifact));
 assert.throws(()=>verifyRuntimeTemplate(runtime,{...artifact,immutableReferences:{a:[{start:1,length:32},{start:1,length:32}]}}));
 assert.throws(()=>verifyRuntimeTemplate(runtime,{...artifact,runtimeTemplateSha256:'0'.repeat(64)}));
});
const collection=a(100),pool=a(101),verifier=CREATOR_ADDRESS.toLowerCase(),zero=a(0),txHash=h(99);
const creation='0x6000';
const manifest={status:'review_only_not_deployed',chainId:8453,compiler:'0.8.24',optimizerRuns:1,viaIR:true,collection:{...artifact,creationTemplate:creation,creationTemplateSha256:sha(creation),constructorArgumentBytes:32},pool:artifact};
const manifestBytes=Buffer.from(JSON.stringify(manifest)),manifestSha256=createHash('sha256').update(manifestBytes).digest('hex');
const input=creation+encodeAbiParameters([{type:'address'}],[verifier]).slice(2);
const values={owner:CREATOR_ADDRESS,CREATOR:CREATOR_ADDRESS,KEY:KEY_ADDRESS,MINT_PROCEEDS_RECIPIENT:CREATOR_ADDRESS,ROYALTY_RECIPIENT, rewardPool:pool,keyMintEnabled:false,randomMintEnabled:false,discountVerifier:zero,entropy:zero,entropyProvider:zero,issuedCount:0n,drawCount:0n,pendingDraws:0n,escrowedKey:0n,availableInPool:0n,DIRECT_PRICE:MODE_KEY_PRICES.direct,BLIND_PRICE:MODE_KEY_PRICES.blind,REGIONAL_PRICE:MODE_KEY_PRICES.regional,collection,key:KEY_ADDRESS,creator:CREATOR_ADDRESS,rankingVerifier:verifier,ROUND_SIZE:100n,FINALITY_DELAY:256n,contribution:15n,paidPurchases:0n,liabilities:0n,openRound:1n,rounds:[0n,0n,false,h(0)],royaltyInfo:[ROYALTY_RECIPIENT,1000n],decimals:18,balanceOf:0n};
function mock({overrides={},tx={},receipt={},code=runtime,chain=8453,tip=200n}={}){
 return {getChainId:async()=>chain,getBlock:async({blockTag,blockNumber})=>({number:blockTag?tip:blockNumber,hash:h(Number(blockTag?tip:blockNumber))}),
 getTransaction:async()=>({to:null,from:CREATOR_ADDRESS,value:0n,input,...tx}),
 getTransactionReceipt:async()=>({to:null,from:CREATOR_ADDRESS,status:'success',contractAddress:collection,transactionHash:txHash,blockNumber:100n,blockHash:h(100),...receipt}),
 getBytecode:async({blockNumber})=>blockNumber===99n?undefined:code,readContract:async({functionName})=>({...values,...overrides})[functionName]};
}
const config=clients=>({clients,manifest,manifestBytes,manifestSha256,txHash,verifier});
test('closed creation evidence verifies both contracts against finalized chain state',async()=>{
 const x=await verifyClosedRewardDeployment(config([mock(),mock({tip:201n})]));assert.equal(x.collection,collection);assert.equal(x.pool,pool);assert.equal(x.verifiedBlock,'200');assert.equal(x.status,'closed_state_verified_not_release_approval');
});
test('wrong manifest, bytecode, payment, state or finality fail closed',async()=>{
 for(const bad of [{overrides:{keyMintEnabled:true}},{overrides:{rankingVerifier:a(9)}},{overrides:{liabilities:1n}},{tx:{value:1n}},{tx:{input:'0x6001'}},{receipt:{status:'reverted'}},{code:'0x6000'},{chain:1},{tip:90n}]){
  await assert.rejects(verifyClosedRewardDeployment(config([mock(),mock(bad)])));
 }
 await assert.rejects(verifyClosedRewardDeployment({...config([mock(),mock()]),manifestSha256:'0'.repeat(64)}));
});
