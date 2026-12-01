import test from 'node:test';
import assert from 'node:assert/strict';
import {rewardRanking} from './reward-ranking.js';
import {CREATOR_ADDRESS} from './launch-config.js';
const address=n=>'0x'+n.toString(16).padStart(40,'0');
const ed=(id,owner)=>({id,chain:{verified:true,minted:true,paidMintVerified:true,ownedBy:owner}});
test('rank distinct islands first then editions then address; exclude creator and configured wallets',()=>{
 const rows=rewardRanking([ed('000001-N',address(1)),ed('000001-S',address(1)),ed('000002-N',address(2)),ed('000003-N',address(3)),ed('000004-N',address(3)),ed('000005-N',CREATOR_ADDRESS),ed('000006-N',address(4))],{excluded:[address(4)]});
 assert.deepEqual(rows.map(x=>[x.address,x.payoutRank]),[[address(3),1],[address(1),2],[address(2),3]]);
});

test('gift and unknown payment provenance cannot enter reward ranking',()=>{
 const gift=ed('000010-N',address(1));gift.chain.paidMintVerified=false;
 const unknown=ed('000011-N',address(2));delete unknown.chain.paidMintVerified;
 const paid=ed('000012-N',address(3));
 assert.deepEqual(rewardRanking([gift,unknown,paid]).map(x=>x.address),[address(3)]);
});
