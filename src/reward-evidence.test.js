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
import {keccak256,decodeFunctionData,parseAbi,toHex,sha256} from 'viem';
import {CREATOR_ADDRESS} from './launch-config.js';
import {loadVerifierPolicy,independentlyReviewRound} from '../server/reward-verifier-review.js';
import {validateApprovalBundle} from './reward-approval.js';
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

test('end-of-block ownership across 100 paid editions, same-block transfers, gift and later transfer',async()=>{
 const wallets=[a,b,c,address(4),address(5),address(6),creator];
 const counts=[30,25,20,10,5,5,5];
 const initial=counts.flatMap((n,i)=>Array(n).fill(wallets[i]));
 const history=initial.map((to,i)=>({args:{from:zero,to,tokenId:BigInt(i+1)},blockNumber:100n,logIndex:i,transactionHash:tx,blockHash}));
 const transfer=(id,from,to,index,block=100n)=>({args:{from,to,tokenId:BigInt(id)},blockNumber:block,logIndex:index,transactionHash:tx,blockHash});
 // The 100th mint closes the round, but later transfers in that same block count.
 for(let id=1;id<=6;id++)history.push(transfer(id,a,wallets[3],99+id));
 history.push(transfer(31,b,wallets[5],106));
 history.push(transfer(101,zero,wallets[4],107)); // free gift
 const future=transfer(7,a,wallets[5],0,101n);
 const canonicalOwners=new Map(initial.map((owner,i)=>[BigInt(i+1),owner]));
 for(let id=1;id<=6;id++)canonicalOwners.set(BigInt(id),wallets[3]);
 canonicalOwners.set(31n,wallets[5]);canonicalOwners.set(101n,wallets[4]);
 const balances=new Map();
 for(const owner of canonicalOwners.values())balances.set(owner,(balances.get(owner)||0n)+1n);
 function client({badHash=false,futureLog=false,wrongOwner=false,approver=creator}={}){
  return {
   getChainId:async()=>8453,
   getBlock:async({blockTag,blockNumber})=>({number:blockTag?500n:blockNumber,hash:blockHash}),
   getBytecode:async({blockNumber})=>blockNumber===99n?undefined:code,
   getLogs:async({fromBlock,toBlock})=>{
    assert.equal(fromBlock,100n);assert.equal(toBlock,100n);
    const logs=history.map(l=>badHash&&l.logIndex===105?{...l,blockHash:'0x'+'9'.repeat(64)}:l);
    return futureLog?[...logs,future]:logs;
   },
   readContract:async({functionName,args,blockNumber})=>{
    if(functionName==='rounds'){assert.equal(blockNumber,500n);return [11250000n,100n,false,'0x'+'0'.repeat(64)];}
    assert.equal(blockNumber,100n);
    switch(functionName){
     case 'collection':return collection;
     case 'creator':case 'rankingVerifier':return approver;
     case 'rewardPool':return pool;
     case 'issuedCount':return 101n;
     case 'paidPurchases':return 100n;
     case 'countedToken':return args[0]<=100n;
     case 'balanceOf':return balances.get(args[0])||0n;
     case 'ownerOf':return wrongOwner&&args[0]===7n?wallets[5]:canonicalOwners.get(args[0]);
     default:throw Error('Unexpected read');
    }
   }
  };
 }
 const result=await buildRewardEvidence(config([client(),client()]));
 assert.deepEqual(result.evidence.ranked,[a,b,c,wallets[3],wallets[5]]);
 assert.deepEqual(result.evidence.rewardBalances.map(r=>[r.address,r.editions]),[[a,24],[b,24],[c,20],[wallets[3],16],[wallets[5],6],[wallets[4],5],[creator,5]].sort((x,y)=>y[1]-x[1]||(x[0]<y[0]?-1:1)));
 assert.equal(result.evidence.paidTokenIds.length,100);
 assert.equal(result.evidence.logs.length,108);
 assert.equal(result.evidence.balances.find(r=>r.address===wallets[4]).editions,6);
 // A separate full pipeline fixture uses the configured creator identity and pinned policy.
 const approvedCreator=CREATOR_ADDRESS.toLowerCase();
 const policyText=JSON.stringify({version:1,rankingRule:'paid_artworks_v1',chainId:8453,status:'approved_independently_reviewed',
  collection,pool,verifier:approvedCreator,collectionCodeHash:codeHash,poolCodeHash:codeHash,
  deploymentBlock:'100',excluded:[creator]});
 // Synthetic test policy only; never use this digest as production approval.
 const digest=sha256(toHex(policyText)).slice(2);
 const policy=loadVerifierPolicy(Buffer.from(policyText),digest);
 const published=await buildRewardEvidence({...policy,round:'1',clients:[client({approver:approvedCreator}),client({approver:approvedCreator})]});
 const review=await independentlyReviewRound({policy,round:'1',published,clients:[client({approver:approvedCreator}),client({approver:approvedCreator})]});
 const bundle={...published,review,policyText};
 const checked=validateApprovalBundle(bundle,{collection,pool,codeHash,poolCodeHash:codeHash},digest);
 assert.deepEqual(checked.winners,[a,b,c,wallets[3],wallets[5]]);
 assert.deepEqual(checked.allocation.map(r=>r.amountAtoms),['6750000','2812500','1125000','337500','225000']);
 assert.equal(checked.carry,0n);
 const decoded=decodeFunctionData({abi:parseAbi(['function finalize(uint256,address[5],bytes32)']),data:review.transaction.data});
 assert.equal(review.transaction.to,pool);assert.equal(review.transaction.value,'0');
 assert.equal(decoded.functionName,'finalize');assert.equal(decoded.args[0],checked.round);
 assert.deepEqual(decoded.args[1].map(x=>x.toLowerCase()),checked.winners);
 assert.equal(decoded.args[2],checked.evidenceHash);
 await assert.rejects(independentlyReviewRound({policy,round:'1',published,clients:[client({approver:approvedCreator}),client({approver:approvedCreator,wrongOwner:true})]}));
 assert.throws(()=>validateApprovalBundle({...bundle,review:{...review,allocation:review.allocation.map((r,i)=>i===0?{...r,amountAtoms:'999'}:r)}},{collection,pool,codeHash,poolCodeHash:codeHash},digest));
 for(const opts of [{badHash:true},{futureLog:true},{wrongOwner:true}])
  await assert.rejects(buildRewardEvidence(config([client(opts),client(opts)])));
});
