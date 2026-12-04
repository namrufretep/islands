import {createPublicClient,http,parseAbi,keccak256,formatEther} from 'viem';
import {base} from 'viem/chains';
import {KEY_ADDRESS,CREATOR_ADDRESS} from '../src/launch-config.js';
import {BASEFRIEND_MARKET} from '../server/stake-verifier.js';
// Read only. Official Pyth chainlist, checked 2026-12-03.
const entropy='0x6e7d74fa7d5c90fef9f0512987605a6d546181bb';
const provider='0x52deaa1c84233f7bb8c8a45baede41091c616506';
const gas=500000;
const urls=['https://mainnet.base.org','https://base-rpc.publicnode.com'];
const clients=urls.map(url=>createPublicClient({chain:base,transport:http(url,{timeout:15000,retryCount:2})}));
const pair=fn=>Promise.all(clients.map(fn));
const repr=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v);
const agree=async(label,fn)=>{const a=await pair(fn);if(repr(a[0]).toLowerCase()!==repr(a[1]).toLowerCase())throw Error(label+' RPC mismatch');return a[0];};
const chain=await agree('chain',c=>c.getChainId());if(chain!==8453)throw Error('Wrong network');
const heads=await pair(c=>c.getBlock({blockTag:'finalized'}));
const blockNumber=heads.reduce((n,b)=>b.number<n?b.number:n,heads[0].number);
const block=await agree('block',async c=>{const b=await c.getBlock({blockNumber});return {hash:b.hash,timestamp:b.timestamp};});
const slot='0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const beacon='0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50';
const admin='0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103';
const zero='0x'+'0'.repeat(64);
async function identify(address){
 const code=await agree(address+' code',c=>c.getBytecode({address,blockNumber}));
 if(!code||code==='0x')throw Error('Missing contract '+address);
 const slots=await Promise.all([slot,beacon,admin].map(s=>agree(address+' slot',async c=>(await c.getStorageAt({address,slot:s,blockNumber}))||zero)));
 const result={address,codeHash:keccak256(code),implementationSlot:slots[0],beaconSlot:slots[1],adminSlot:slots[2]};
 if(slots[0]!==zero){const impl='0x'+slots[0].slice(-40);const b=await agree('implementation '+impl,c=>c.getBytecode({address:impl,blockNumber}));if(!b||b==='0x')throw Error('Missing implementation');result.implementation=impl;result.implementationCodeHash=keccak256(b);}
 return result;
}
const abi=parseAbi(['function getDefaultProvider() view returns(address)','function getFeeV2(address,uint32) view returns(uint128)','function decimals() view returns(uint8)','function paymentToken() view returns(address)']);
const read=(address,functionName,args=[])=>agree(functionName,c=>c.readContract({address,abi,functionName,args,blockNumber}));
const [key,market,pyth]=await Promise.all([identify(KEY_ADDRESS),identify(BASEFRIEND_MARKET),identify(entropy)]);
const [actualProvider,fee,decimals,paymentToken,creatorBalance,nonce]=await Promise.all([
 read(entropy,'getDefaultProvider'),read(entropy,'getFeeV2',[provider,gas]),read(KEY_ADDRESS,'decimals'),read(BASEFRIEND_MARKET,'paymentToken'),
 agree('creator balance',c=>c.getBalance({address:CREATOR_ADDRESS,blockNumber})),agree('creator nonce',c=>c.getTransactionCount({address:CREATOR_ADDRESS,blockNumber}))]);
if(actualProvider.toLowerCase()!==provider||decimals!==18||paymentToken.toLowerCase()!==KEY_ADDRESS.toLowerCase())throw Error('Unexpected dependency configuration');
const pendingNonces=await pair(c=>c.getTransactionCount({address:CREATOR_ADDRESS,blockTag:'pending'}));
const report={status:'read_only_dependency_observations_not_approval',chainId:chain,blockNumber,block,key,market,pyth,provider,callbackGas:gas,entropyFeeWei:fee,entropyFeeEth:formatEther(fee),decimals,paymentToken,creatorBalanceWei:creatorBalance,finalizedNonce:nonce,pendingNonces,transactionSent:false,publicMintApproved:false,limitations:['EIP-1967 slots are observations, not exhaustive proxy detection or authority review.','Fee and nonces may change.','No actual callback, staking index completeness, signer provisioning, independent security approval or wallet warning clearance established.']};
console.log('DEPENDENCY_PREFLIGHT '+repr(report));
