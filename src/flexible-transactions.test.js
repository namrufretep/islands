import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeEventTopics,encodeAbiParameters,parseAbi,keccak256,encodeFunctionData} from 'viem';
import {flexibleAbi} from './flexible-checkout.js';
import {assertSamePlan,assertFlexibleWallet,verifyFlexibleReceipt,executeFlexiblePlan,flexiblePendingKey,verifyApprovalRecovery,checkConfirmedApproval,approvalRecoveryRecord,hashlessApprovalAsset,reviewHashlessApproval} from './flexible-transactions.js';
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

test('approval recovery needs two matching confirmed Base snapshots, not L1 finality',async()=>{
 const data=encodeFunctionData({abi:parseAbi(['function approve(address,uint256) returns(bool)']),functionName:'approve',args:[collection,350000n]});
 const record={state:'submitted',hash:txHash,to:KEY_ADDRESS,dataHash:keccak256(data),value:'0',action:'approve'},blockHash='0x'+'11'.repeat(32),snapshotHash='0x'+'22'.repeat(32);
 const receipt={transactionHash:txHash,from:account,to:KEY_ADDRESS,status:'success',blockNumber:100n,blockHash},actual={hash:txHash,from:account,to:KEY_ADDRESS,input:data,value:0n,blockNumber:100n,blockHash};
 const mk=({head=101n,allowance=350000n,tipHash=snapshotHash,txBlockHash=blockHash}={})=>({getBlock:async({blockTag,blockNumber})=>{assert.notEqual(blockTag,'finalized');const number=blockNumber??head;return {number,hash:number===100n?txBlockHash:tipHash};},getTransactionReceipt:async()=>receipt,getTransaction:async()=>actual,readContract:async()=>allowance});
 const args={config:{collection,assets:[asset]},record,account,verifyDeployment:async()=>{}};
 assert.equal(await checkConfirmedApproval({...args,clients:[mk(),mk()]}),350000n);
 await assert.rejects(checkConfirmedApproval({...args,clients:[mk(),mk({head:100n})]}),/two Base confirmations/);
 await assert.rejects(checkConfirmedApproval({...args,clients:[mk(),mk({allowance:1n})]}),/allowance/);
 await assert.rejects(checkConfirmedApproval({...args,clients:[mk(),mk({tipHash:'0x'+'33'.repeat(32)})]}),/disagree/);
 await assert.rejects(checkConfirmedApproval({...args,clients:[mk(),mk({txBlockHash:'0x'+'44'.repeat(32)})]}),/block mismatch/);
 await assert.rejects(checkConfirmedApproval({...args,record:{...record,action:'mint'},clients:[mk(),mk()]}),/approval/);
});

test('hashless approval can be recovered only with original matching transaction hash',()=>{
 const record={state:'unknown',to:KEY_ADDRESS,dataHash:keccak256('0x1234'),value:'0',action:'approve'};
 const candidate=approvalRecoveryRecord(record,txHash);
 assert.equal(candidate.hash,txHash);assert.equal(candidate.state,'submitted');assert.equal(record.state,'unknown');
 assert.throws(()=>approvalRecoveryRecord(record,'not a hash'));
 assert.throws(()=>approvalRecoveryRecord({...record,action:'mint'},txHash),/purchase lock retained/);
 assert.throws(()=>approvalRecoveryRecord({...record,action:'atomic-checkout'},txHash));
 assert.throws(()=>approvalRecoveryRecord(candidate,'0x'+'cd'.repeat(32)),/differs/);
});

test('hashless approval review uses two agreeing snapshots and never clears paid or known transactions',async()=>{
 const record={state:'unknown',to:KEY_ADDRESS,dataHash:keccak256('0x1234'),value:'0',action:'approve'};
 const key=flexiblePendingKey(collection,account),blockHash='0x'+'44'.repeat(32);
 let raw=JSON.stringify(record),removed=0;
 const provider={request:async({method})=>{if(method==='eth_chainId')return '0x2105';if(method==='eth_accounts')return [account];assert.fail('Unexpected wallet request');}};
 const wallet={address:account,provider},storage={getItem:k=>{assert.equal(k,key);return raw;},removeItem:k=>{assert.equal(k,key);raw=null;removed++;}};
 const mk=(amount=350000n,latest=amount,tip=blockHash)=>({getBlock:async({blockNumber})=>({number:blockNumber??101n,hash:tip}),readContract:async({blockNumber})=>blockNumber===undefined?latest:amount});
 const args={config:{transactions:true,collection,assets:[asset]},wallet,getWallet:()=>wallet,storage,locks:{request:async(k,o,fn)=>fn({})},historyChecked:true,verifyDeployment:async()=>{},clients:[mk(),mk()]};
 assert.equal(hashlessApprovalAsset(record,[asset]),asset);
 for(const bad of [{...record,action:'mint'},{...record,action:'atomic-checkout'},{...record,state:'submitted',hash:txHash},{...record,hash:txHash},{...record,to:collection},{...record,value:'1'},{...record,dataHash:'invalid'}]){
  raw=JSON.stringify(bad);await assert.rejects(reviewHashlessApproval(args),/Only a hashless approval/);assert.equal(removed,0);
 }
 raw=JSON.stringify(record);
 await assert.rejects(reviewHashlessApproval({...args,historyChecked:false}),/history/);
 await assert.rejects(reviewHashlessApproval({...args,clients:[mk(),mk(1n)]}),/disagree/);
 await assert.rejects(reviewHashlessApproval({...args,clients:[mk(),mk(350000n,0n)]}),/changed/);
 await assert.rejects(reviewHashlessApproval({...args,clients:[mk(),mk(350000n,350000n,'0x'+'55'.repeat(32))]}),/disagree/);
 await assert.rejects(reviewHashlessApproval({...args,verifyDeployment:async()=>{throw Error('wrong runtime');}}),/wrong runtime/);
 assert.equal(removed,0);
 const result=await reviewHashlessApproval(args);assert.equal(result.amount,350000n);assert.equal(removed,1);assert.equal(raw,null);
});

test('wallet assertions distinguish network, account and mid-request changes',async()=>{
 const wrongChain={request:async({method})=>method==='eth_chainId'?'0x1':[account]},wrongWallet={provider:wrongChain,address:account};
 await assert.rejects(assertFlexibleWallet(wrongWallet,()=>wrongWallet),/not on Base/);
 const wrongAccount={request:async({method})=>method==='eth_chainId'?'0x2105':[CREATOR_ADDRESS]},accountWallet={provider:wrongAccount,address:account};
 await assert.rejects(assertFlexibleWallet(accountWallet,()=>accountWallet),/account changed/);
 let current;
 const switched={request:async({method})=>{current={provider:switched,address:CREATOR_ADDRESS};return method==='eth_chainId'?'0x2105':[account];}};
 const original={provider:switched,address:account};current=original;
 await assert.rejects(assertFlexibleWallet(original,()=>current),/Wallet changed/);
});
