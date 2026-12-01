// Read only. Requires the actual creation transaction and address after owner-authorized deployment.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createPublicClient,http,keccak256,isAddress,isHex,size,parseAbi,zeroAddress} from 'viem';
import {base} from 'viem/chains';
import {verifyRuntimeTemplate} from '../src/deployment-verification.js';
import {CREATOR_ADDRESS,KEY_ADDRESS,ROYALTY_RECIPIENT,MODE_KEY_PRICES,MAINNET_RPC} from '../src/launch-config.js';
const address=process.env.ISLANDS_DEPLOYED_ADDRESS,hash=process.env.ISLANDS_DEPLOYMENT_TX;
if(!isAddress(address||'')||!isHex(hash||'')||size(hash)!==32)throw Error('Supply deployed address and creation transaction hash; no transaction will be sent.');
const artifact=JSON.parse(readFileSync(new URL('../public/launch/artifacts.json',import.meta.url)));
for(const [name,sha] of Object.entries(artifact.sourceSha256))if(createHash('sha256').update(readFileSync(new URL('../contracts/'+name,import.meta.url))).digest('hex')!==sha)throw Error('Stale artifact');
const urls=[process.env.ISLANDS_BASE_RPC_A||MAINNET_RPC,process.env.ISLANDS_BASE_RPC_B||'https://base-rpc.publicnode.com'];
if(new URL(urls[0]).origin===new URL(urls[1]).origin)throw Error('Two RPC origins required');
const clients=urls.map(url=>createPublicClient({chain:base,transport:http(url,{retryCount:2,retryDelay:750})}));
const abi=parseAbi(['function owner() view returns(address)','function CREATOR() view returns(address)','function KEY() view returns(address)','function MINT_PROCEEDS_RECIPIENT() view returns(address)','function ROYALTY_RECIPIENT() view returns(address)','function royaltyInfo(uint256,uint256) view returns(address,uint256)','function contractURI() view returns(string)','function name() view returns(string)','function symbol() view returns(string)','function keyMintEnabled() view returns(bool)','function randomMintEnabled() view returns(bool)','function discountVerifier() view returns(address)','function verifierVersion() view returns(uint256)','function entropy() view returns(address)','function drawCount() view returns(uint256)','function escrowedKey() view returns(uint256)','function DIRECT_PRICE() view returns(uint256)','function BLIND_PRICE() view returns(uint256)','function REGIONAL_PRICE() view returns(uint256)']);
const same=(a,b)=>a?.toLowerCase()===b?.toLowerCase();
const stringify=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?String(v):v);
const results=await Promise.all(clients.map(async c=>{
 if(await c.getChainId()!==8453)throw Error('Wrong network');
 const [tx,receipt]=await Promise.all([c.getTransaction({hash}),c.getTransactionReceipt({hash})]);
 if(tx.to!==null||!same(tx.from,CREATOR_ADDRESS)||tx.value!==0n||!same(tx.input,artifact.bytecode)||receipt.status!=='success'||!same(receipt.contractAddress,address))throw Error('Wrong creation transaction');
 // Verify original deployment state at the creation block, not a guessed current configuration.
 const blockNumber=receipt.blockNumber;
 const block=await c.getBlock({blockNumber});
 if(!same(block.hash,receipt.blockHash))throw Error('Deployment block mismatch');
 const actual=await c.getBytecode({address,blockNumber});
 const runtimeHash=verifyRuntimeTemplate(actual,artifact.runtimeTemplate,artifact.immutableReferences);
 const read=functionName=>c.readContract({address,abi,functionName,blockNumber,...(functionName==='royaltyInfo'?{args:[1n,10000n]}:{})});
 const names=['owner','CREATOR','KEY','MINT_PROCEEDS_RECIPIENT','ROYALTY_RECIPIENT','royaltyInfo','contractURI','name','symbol','keyMintEnabled','randomMintEnabled','discountVerifier','verifierVersion','entropy','drawCount','escrowedKey','DIRECT_PRICE','BLIND_PRICE','REGIONAL_PRICE'];
 const v=Object.fromEntries(await Promise.all(names.map(async n=>[n,await read(n)])));
 if(!same(v.owner,CREATOR_ADDRESS)||!same(v.CREATOR,CREATOR_ADDRESS)||!same(v.MINT_PROCEEDS_RECIPIENT,CREATOR_ADDRESS)||!same(v.KEY,KEY_ADDRESS)||!same(v.ROYALTY_RECIPIENT,ROYALTY_RECIPIENT)||!same(v.royaltyInfo[0],ROYALTY_RECIPIENT)||v.royaltyInfo[1]!==1000n||v.contractURI!=='https://islands-kappa.vercel.app/nft/collection.json'||v.name!=='ISLANDS'||v.symbol!=='ISLANDS'||v.keyMintEnabled||v.randomMintEnabled||!same(v.discountVerifier,zeroAddress)||!same(v.entropy,zeroAddress)||v.verifierVersion!==0n||v.drawCount!==0n||v.escrowedKey!==0n||v.DIRECT_PRICE!==MODE_KEY_PRICES.direct||v.BLIND_PRICE!==MODE_KEY_PRICES.blind||v.REGIONAL_PRICE!==MODE_KEY_PRICES.regional)throw Error('Unexpected initial contract state');
 return {blockNumber,blockHash:block.hash,runtimeHash,initialState:v};
}));
if(stringify(results[0])!==stringify(results[1]))throw Error('RPC verification disagreement');
const report={status:'creation_verified_on_two_rpcs',chainId:8453,address,creationTx:hash,sourceCommit:artifact.sourceCommit,creationCodeHash:keccak256(artifact.bytecode),...results[0],publicMintApproved:false,notes:'Initial state only; check current configuration and complete security and release gates separately.'};
writeFileSync(new URL('../public/launch/deployment-verification.json',import.meta.url),stringify(report)+'\n');
console.log(stringify(report));
