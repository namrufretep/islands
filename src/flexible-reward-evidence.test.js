import test from 'node:test';
import assert from 'node:assert/strict';
import {keccak256} from 'viem';
import {buildFlexibleRewardEvidence} from '../server/flexible-reward-evidence.js';
import {CREATOR_ADDRESS,KEY_ADDRESS} from './launch-config.js';
const addr=n=>'0x'+n.toString(16).padStart(40,'0');
const collection=addr(10),pool=addr(11),a=addr(1),b=addr(2),zero=addr(0),alt=addr(20),third=addr(21),creator=CREATOR_ADDRESS.toLowerCase();
const tokens=[KEY_ADDRESS.toLowerCase(),alt,third],assets=tokens.map(address=>({address,reviewed:true}));
const blockHash='0x'+'1'.repeat(64),tx='0x'+'2'.repeat(64),code='0x6000',codeHash=keccak256(code);
const owners=Array.from({length:101},(_,i)=>i<60?creator:i<85?a:b);
const logs=owners.map((to,i)=>({args:{from:zero,to,tokenId:BigInt(i+1)},blockNumber:100n,logIndex:i,transactionHash:tx,blockHash}));
function mock({paid=100n,wrongOwner=false,funds=1500n,listed=tokens,finalized=500n}={}){
 return {getChainId:async()=>8453,getBlock:async({blockTag,blockNumber})=>({number:blockTag?finalized:blockNumber,hash:blockHash}),getBytecode:async({blockNumber})=>blockNumber===99n?undefined:code,getLogs:async()=>logs,
 readContract:async({functionName,args})=>{
  switch(functionName){
   case 'rounds':return [100n,false,'0x'+'0'.repeat(64)];
   case 'roundPolicy':return [1500,100,[6000,2500,1000,300,200],0n];
   case 'collection':return collection;
   case 'creator':return creator;
   case 'rewardPool':return pool;
   case 'issuedCount':return 101n;
   case 'paidPurchases':return paid;
   case 'tokens':return listed[Number(args[0])];
   case 'funds':return args[1]===alt?funds:3000n;
   case 'countedToken':return args[0]<=100n;
   case 'ownerOf':return wrongOwner?a:owners[Number(args[0])-1];
   case 'balanceOf':return BigInt(owners.filter(x=>x===args[0]).length);
   default:throw Error('Unexpected read');
  }
 }};
}
const config=clients=>({clients,collection,pool,collectionCodeHash:codeHash,poolCodeHash:codeHash,deploymentBlock:100n,round:1n,assets});
test('multi-token reward evidence excludes creator and gifts, ranks paid artworks and retains separate funds',async()=>{
 const x=await buildFlexibleRewardEvidence(config([mock(),mock()]));
 const y=await buildFlexibleRewardEvidence(config([mock(),mock()]));
 assert.equal(x.evidenceHash,y.evidenceHash);assert.equal(x.evidence.version,5);
 assert.deepEqual(x.evidence.ranked,[a,b,zero,zero,zero]);assert.equal(x.evidence.paidTokenIds.length,100);
 assert.equal(x.evidence.funds[alt],'1500');assert.equal(x.evidence.funds[tokens[0]],'3000');
});
test('rejects divergent funds, unreviewed payment token, invalid ownership and immature rounds',async()=>{
 for(const clients of [[mock(),mock({funds:1501n})],[mock({listed:[tokens[0],alt,addr(99)]}),mock({listed:[tokens[0],alt,addr(99)]})],[mock({wrongOwner:true}),mock({wrongOwner:true})],[mock({paid:99n}),mock({paid:99n})],[mock({finalized:200n}),mock({finalized:200n})]])await assert.rejects(buildFlexibleRewardEvidence(config(clients)));
});
