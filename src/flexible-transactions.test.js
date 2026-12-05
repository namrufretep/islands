import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeEventTopics,encodeAbiParameters,parseAbi,keccak256,encodeFunctionData} from 'viem';
import {flexibleAbi} from './flexible-checkout.js';
import {assertSamePlan,assertFlexibleWallet,verifyFlexibleReceipt,executeFlexiblePlan,flexiblePendingKey,verifyApprovalRecovery} from './flexible-transactions.js';
import {CREATOR_ADDRESS,KEY_ADDRESS} from './launch-config.js';
const account='0x'+'56'.repeat(20),collection='0x'+'12'.repeat(20),asset={address:KEY_ADDRESS},txHash='0x'+'ab'.repeat(32);
const s={account,collection,asset,selection:{mode:'direct',tokenId:1n}},p={action:'mint',to:collection,price:350000n,value:0n,data:'0x1234'};
const event={address:collection,topics:encodeEventTopics({abi:flexibleAbi,eventName:'PaidMint',args:{tokenId:1n,payer:account,recipient:account}}),data:encodeAbiParameters([{type:'address'},{type:'uint256'},{type:'address'}],[KEY_ADDRESS,p.price,CREATOR_ADDRESS])};
test('only exact reviewed transaction plan may proceed',()=>{
 assert.doesNotThrow(()=>assertSamePlan(p,{...p}));
 for(const change of [{action:'approve'},{price:1n},{value:1n},{to:KEY_ADDRESS},{data:'0x1235'}])assert.throws(()=>assertSamePlan(p,{...p,...change}),/changed/);
});
test('receipt must contain matching paid mint event',()=>{
 const receipt={status:'success',from:account,to:collection,logs:[event]};
 assert.equal(verifyFlexibleReceipt(receipt,s,p).tokenId,1n);
 assert.throws(()=>verifyFlexibleReceipt({...receipt,logs:[]},s,p),/missing/);
 assert.throws(()=>verifyFlexibleReceipt(receipt,s,{...p,price:1n}),/missing/);
 assert.throws(()=>verifyFlexibleReceipt({...receipt,from:CREATOR_ADDRESS},s,p),/identity/);
 assert.throws(()=>verifyFlexibleReceipt({...receipt,status:'reverted'},s,p),/reverted/);
});
test('wallet changes, wrong network and unresolved submissions fail closed',async()=>{
 const provider={request:async({method})=>method==='eth_chainId'?'0x2105':[account]},wallet={address:account,provider},getWallet=()=>wallet;
 await assertFlexibleWallet(wallet,getWallet);
 await assert.rejects(assertFlexibleWallet(wallet,()=>({...wallet,address:CREATOR_ADDRESS})),/changed/);
 await assert.rejects(assertFlexibleWallet({...wallet,provider:{request:async()=> '0x1'}},getWallet),/changed/);
 const args={config:{transactions:true,collection},wallet,getWallet,storage:{getItem:()=>txHash},locks:{request:async(key,options,fn)=>fn({})}};
 await assert.rejects(executeFlexiblePlan(args),/unresolved/);
 await assert.rejects(executeFlexiblePlan({...args,config:{collection}}),/unavailable/);
 await assert.rejects(executeFlexiblePlan({...args,locks:{request:async(key,options,fn)=>fn(null)}}),/unresolved/);
 assert.equal(flexiblePendingKey(collection,account),'islands:flexible-pending:8453:'+collection+':'+account);
});

test('approval recovery verifies exact transaction, spender and amount, never unlocks a mint',()=>{const data=encodeFunctionData({abi:parseAbi(['function approve(address,uint256) returns(bool)']),functionName:'approve',args:[collection,350000n]});const record={state:'submitted',hash:txHash,to:KEY_ADDRESS,dataHash:keccak256(data),value:'0',action:'approve'};const receipt={transactionHash:txHash,from:account,to:KEY_ADDRESS,status:'success'},actual={hash:txHash,from:account,to:KEY_ADDRESS,input:data,value:0n};const args={receipt,actual,record,account,collection,assets:[asset],txHash};assert.equal(verifyApprovalRecovery(args),350000n);assert.throws(()=>verifyApprovalRecovery({...args,record:{...record,action:'mint'}}));assert.throws(()=>verifyApprovalRecovery({...args,collection:CREATOR_ADDRESS}));assert.throws(()=>verifyApprovalRecovery({...args,actual:{...actual,value:1n}}));});
