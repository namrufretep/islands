import test from 'node:test';
import assert from 'node:assert/strict';
import {zeroAddress,encodeEventTopics} from 'viem';
import {creatorMintAbi} from './creator-mint.js';
import {indexedMintHashes,readMintProvenance} from './mint-provenance.js';
const collection='0x'+'ab'.repeat(20),minter='0x'+'cd'.repeat(20),owner='0x'+'ef'.repeat(20),hash='0x'+'12'.repeat(32),blockHash='0x'+'34'.repeat(32);
test('indexed history locates original issuance, not later transfer, including pagination',async()=>{
 const urls=[];
 const result=await indexedMintHashes(collection,271,async url=>{urls.push(url);return {ok:true,json:async()=>urls.length===1?{items:[{from:{hash:owner},transaction_hash:hash}],next_page_params:{index:7}}:{items:[{from:{hash:zeroAddress},transaction_hash:hash}]}};});
 assert.deepEqual(result,[hash]);assert.match(urls[1],/index=7/);
});
test('index candidate cannot replace canonical receipt verification or current ownership',async()=>{
 const block=66190000n,inventory={ownership:new Map([['000136-N',owner]]),block};
 const receipt={status:'success',transactionHash:hash,blockNumber:block,blockHash,logs:[{address:collection,topics:encodeEventTopics({abi:creatorMintAbi,eventName:'Transfer',args:{from:zeroAddress,to:minter,tokenId:271n}}),data:'0x'}]};
 const fetcher=async()=>({ok:true,json:async()=>({items:[{from:{hash:zeroAddress},transaction_hash:hash}]})});
 const client={getBlock:async()=>({hash:blockHash}),getTransactionReceipt:async()=>receipt,getLogs:async()=>[]};
 assert.equal((await readMintProvenance(client,{collection},inventory,{fetcher})).get('000136-N'),minter);
 receipt.status='reverted';
 assert.equal((await readMintProvenance(client,{collection},inventory,{fetcher})).size,0);
});
