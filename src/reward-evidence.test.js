import test from 'node:test';
import assert from 'node:assert/strict';
import {rankTransfers,rewardClients} from '../server/reward-evidence.js';
const address=n=>'0x'+n.toString(16).padStart(40,'0');
const zero=address(0),a=address(1),b=address(2),c=address(3);
const event=(index,id,from,to)=>({block:'100',index,id:String(id),from,to});
test('reconstructs current ownership, counts artworks separately, excludes creator and breaks ties deterministically',()=>{
 const logs=[event(0,1,zero,a),event(1,2,zero,a),event(2,3,zero,b),event(3,5,zero,c),event(4,5,c,b),event(5,7,zero,c)];
 const r=rankTransfers(logs,[b],new Set(['1','2','3','5','7']));assert.deepEqual(r.ranked,[a,c]);
 assert.deepEqual(r.balances.map(x=>[x.address,x.islands,x.editions]),[[a,1,2],[b,2,2],[c,1,1]]);
});
test('rejects missing history, duplicate events, double mint and reverse order',()=>{
 const mint=event(0,1,zero,a),move=event(1,1,a,b);
 for(const logs of [[move],[mint,mint],[mint,event(1,1,zero,b)],[move,mint]])assert.throws(()=>rankTransfers(logs,[],new Set()));
});
test('requires distinct HTTPS providers',()=>{
 assert.throws(()=>rewardClients('https://same.example/a','https://same.example/b'));
 assert.throws(()=>rewardClients('http://one.example','https://two.example'));
});

import {buildRewardEvidence} from '../server/reward-evidence.js';
import {keccak256} from 'viem';
const collection=address(10),pool=address(11),creator=address(12),verifier=address(13);
const blockHash='0x'+'1'.repeat(64),tx='0x'+'2'.repeat(64);
const code='0x6000',codeHash=keccak256(code);
const log=Array.from({length:101},(_,i)=>({args:{from:zero,to:i===100?b:a,tokenId:BigInt(i+1)},blockNumber:100n,logIndex:i,transactionHash:tx,blockHash}));
function mock({issued=101n,logs=log,owner=a,paid=100n,eligible=id=>id<=100n,chain=8453,finalized=500n,block=blockHash}={}){
 return {
  getChainId:async()=>chain,
  getBlock:async({blockTag})=>({number:blockTag?finalized:100n,hash:block}),
  getBytecode:async({blockNumber})=>blockNumber===99n?undefined:code,
  getLogs:async()=>logs,
  readContract:async({functionName,args})=>({
   rounds:[1000n,100n,false,'0x'+'0'.repeat(64)],collection,creator,rankingVerifier:verifier,rewardPool:pool,issuedCount:issued,paidPurchases:paid,countedToken:args?eligible(args[0]):false,balanceOf:args?.[0]===a?100n:1n,ownerOf:args?.[0]===101n?b:owner
  })[functionName]
 };
}
const config=clients=>({clients,collection,pool,collectionCodeHash:codeHash,poolCodeHash:codeHash,deploymentBlock:100n,round:1n});
test('two matching finalized sources produce reproducible evidence, padded to five slots',async()=>{
 const x=await buildRewardEvidence(config([mock(),mock()]));
 const y=await buildRewardEvidence(config([mock(),mock()]));
 assert.equal(x.evidenceHash,y.evidenceHash);
 assert.deepEqual(x.evidence.ranked,[a,zero,zero,zero,zero]);assert.equal(x.evidence.issued,'101');assert.equal(x.evidence.paidTokenIds.length,100);assert.equal(x.evidence.rewardBalances.length,1);
});
test('rejects shared missing issuance, inconsistent logs, wrong owner, wrong chain and nonfinal round',async()=>{
 for(const clients of [
  [mock({logs:[]}),mock({logs:[]})],
  [mock(),mock({logs:[]})],
  [mock({owner:b}),mock({owner:b})],
  [mock({paid:99n}),mock({paid:99n})],
  [mock({eligible:id=>id<100n}),mock({eligible:id=>id<100n})],
  [mock(),mock({eligible:id=>id!==100n})],
  [mock(),mock({chain:1})],
  [mock({finalized:200n}),mock({finalized:200n})],
  [mock(),mock({block:'0x'+'3'.repeat(64)})]
 ])await assert.rejects(buildRewardEvidence(config(clients)));
});

test('gifts never qualify; a paid NFT stays eligible after transfer; orientations count separately',()=>{
 const logs=[event(0,1,zero,a),event(1,2,zero,a),event(2,3,zero,b),event(3,5,zero,b),event(4,1,a,c),event(5,2,a,c)];
 const r=rankTransfers(logs,[],new Set(['1','2']));
 assert.deepEqual(r.ranked,[c]);assert.deepEqual(r.rewardBalances,[{address:c,islands:1,editions:2}]);
 assert.equal(r.balances.find(x=>x.address===b).islands,2);
 assert.throws(()=>rankTransfers(logs,[],new Set(['999'])));
 assert.throws(()=>rankTransfers(logs,[]));
});

test('more artworks wins even with fewer geographic islands',()=>{const logs=[event(0,1,zero,a),event(1,2,zero,a),event(2,3,zero,a),event(3,4,zero,a),event(4,5,zero,b),event(5,7,zero,b),event(6,9,zero,b)];assert.deepEqual(rankTransfers(logs,[],new Set(logs.map(l=>l.id))).ranked,[a,b]);});
