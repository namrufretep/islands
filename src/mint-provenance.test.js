import test from 'node:test';
import assert from 'node:assert/strict';
import {zeroAddress,encodeEventTopics} from 'viem';
import {creatorMintAbi} from './creator-mint.js';
import {indexedMintHashes,readMintProvenance,readMintHistory} from './mint-provenance.js';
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

test('mint ordering records only original issuance log position in a canonical successful receipt',async()=>{
 const snapshot=66190050n,mintBlock=66190000n,inventory={ownership:new Map([['000136-N',owner]]),block:snapshot};
 const log=(from,to,logIndex)=>({address:collection,topics:encodeEventTopics({abi:creatorMintAbi,eventName:'Transfer',args:{from,to,tokenId:271n}}),data:'0x',logIndex});
 const receipt={status:'success',transactionHash:hash,blockNumber:mintBlock,blockHash,logs:[log(zeroAddress,minter,17),log(minter,owner,19)]};
 const fetcher=async()=>({ok:true,json:async()=>({items:[{from:{hash:zeroAddress},transaction_hash:hash}]})});
 const client={getBlock:async()=>({hash:blockHash}),getTransactionReceipt:async()=>receipt,getLogs:async()=>[]};
 const records=await readMintHistory(client,{collection},inventory,{fetcher});
 assert.deepEqual(records.get('000136-N'),{minter,blockNumber:mintBlock,logIndex:17});
 receipt.blockHash='0x'+'99'.repeat(32);
 assert.equal((await readMintHistory(client,{collection},inventory,{fetcher})).size,0);
});
