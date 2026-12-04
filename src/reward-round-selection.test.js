import test from 'node:test';
import assert from 'node:assert/strict';
import {keccak256} from 'viem';
import {nextRewardRound} from '../server/reward-round-selection.js';
const code='0x6000',hash=keccak256(code);
const policy={collection:'0x0000000000000000000000000000000000000001',pool:'0x0000000000000000000000000000000000000002',collectionCodeHash:hash,poolCodeHash:hash};
function mock({paid=301n,tip=500n,rounds=[[1n,100n,true],[1n,200n,false],[1n,300n,false]],bytecode=code,chain=8453}={}){
 return {getChainId:async()=>chain,getBlock:async()=>({number:tip}),getBytecode:async()=>bytecode,readContract:async({functionName,args})=>functionName==='paidPurchases'?paid:rounds[Number(args[0])-1]};
}
test('selects oldest completed unapproved round at common finalized height',async()=>{
 assert.equal(await nextRewardRound({clients:[mock(),mock({tip:480n})],policy}),'2');
 assert.equal(await nextRewardRound({clients:[mock(),mock({tip:450n})],policy}),null);
 assert.equal(await nextRewardRound({clients:[mock({paid:99n}),mock({paid:99n})],policy}),null);
});
test('wrong chain, contract code, inconsistent RPC and scan cap fail closed',async()=>{
 for(const bad of [{paid:200n},{bytecode:'0x6001'},{chain:1}])await assert.rejects(nextRewardRound({clients:[mock(),mock(bad)],policy}));
 await assert.rejects(nextRewardRound({clients:[mock(),mock()],policy,maxRounds:2n}));
});
