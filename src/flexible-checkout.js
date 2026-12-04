import {parseAbi, isAddress, zeroAddress, encodeFunctionData, parseUnits, formatUnits, keccak256, stringToHex} from 'viem';
import {CREATOR_ADDRESS,KEY_ADDRESS} from './launch-config.js';
export const FLEXIBLE_DEFAULT_KEY=Object.freeze({blind:350000n*10n**18n,regional:600000n*10n**18n,direct:1000000n*10n**18n});
export const FLEXIBLE_MODES=Object.freeze({blind:0,regional:1,direct:2});
export const flexibleAbi=parseAbi([
 'function owner() view returns (address)','function CREATOR() view returns (address)','function KEY() view returns (address)','function rewardPool() view returns (address)',
 'function keyMintEnabled() view returns (bool)','function randomMintEnabled() view returns (bool)',
 'function payments(address) view returns (bool enabled,uint128 discovery,uint128 expedition,uint128 destination)',
 'function paymentTokens(uint256) view returns (address)','function priceForStake(address,uint8,uint256) view returns (uint256)',
 'function configurePayment(address,bool,uint128,uint128,uint128)',
 'function registerIslandBatch((uint256 islandId,bytes32 region,bytes32 northImageSha256,bytes32 southImageSha256)[])',
 'function mintWithToken(uint256,address,uint256,bytes32,address)',
 'function requestRandomMint(address,bytes32,address,uint256) payable returns (uint256)',
 'function mintOffers(uint256) view returns (bool listed,string metadataURI)',
 'function verifierVersion() view returns (uint256)','function quoteNonces(address) view returns (uint256)',
 'function discountVerifier() view returns (address)',
 'function availableInPool(bytes32) view returns (uint256)','function entropyFee() view returns (uint256)',
 'function pendingDrawForPayer(address) view returns (uint256)','function pendingDraws() view returns (uint256)','function admissionClosesAt() view returns (uint256)',
 'function editions(uint256) view returns (bytes32 metadataHash,bytes32 imageSha256)',
 'function mintWithStakingQuote((address payer,address recipient,address paymentToken,uint256 tokenId,uint256 basePrice,uint256 stakedKeys,uint256 stakeBlock,uint256 issuedAt,uint256 deadline,uint256 nonce,uint256 verifierVersion,bytes32 metadataHash),bytes,uint256)',
 'function requestRandomMintWithQuote((address payer,address recipient,address paymentToken,bytes32 region,uint256 basePrice,uint256 stakedKeys,uint256 stakeBlock,uint256 issuedAt,uint256 deadline,uint256 nonce,uint256 verifierVersion),bytes,uint256) payable returns (uint256)',
 'function randomRefunds(address,address) view returns (uint256)','function withdrawRandomRefund(address)',
 'event PaidMint(uint256 indexed tokenId,address indexed payer,address indexed recipient,address paymentToken,uint256 price,address payout)'
]);
const addr=v=>typeof v==='string'&&isAddress(v)&&v.toLowerCase()!==zeroAddress;
const eq=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const hash=v=>typeof v==='string'&&/^0x[0-9a-f]{64}$/i.test(v)&&!/^0x0+$/.test(v);
export function flexiblePriceAtoms(value,decimals){
 if(!Number.isInteger(decimals)||decimals<0||decimals>36||typeof value!=='string'||!/^\d{1,39}(\.\d+)?$/.test(value)||((value.split('.')[1]||'').length>decimals))throw Error('Invalid exact token amount');
 const n=parseUnits(value,decimals);
 if(n<100n||n>=2n**128n)throw Error('Price outside contract bounds');return n;
}
export function encodePriceUpdate({token,enabled,discovery,expedition,destination,decimals}){
 if(!addr(token)||typeof enabled!=='boolean')throw Error('Invalid payment token');
 return encodeFunctionData({abi:flexibleAbi,functionName:'configurePayment',args:[token,enabled,...[discovery,expedition,destination].map(v=>flexiblePriceAtoms(v,decimals))]});
}
export function encodeIslandBatch(rows){
 if(!Array.isArray(rows)||rows.length<1||rows.length>16)throw Error('Invalid batch size');
 const seen=new Set();
 const args=rows.map(r=>{
  if(!Number.isSafeInteger(r.islandId)||r.islandId<1||seen.has(r.islandId)||!hash(r.northImageSha256)||!hash(r.southImageSha256)||typeof r.region!=='string'||!r.region.trim()||r.region!==r.region.trim())throw Error('Invalid island');
  seen.add(r.islandId);return {...r,islandId:BigInt(r.islandId),region:keccak256(stringToHex(r.region))};
 });
 return encodeFunctionData({abi:flexibleAbi,functionName:'registerIslandBatch',args:[args]});
}
// Read only. Do not mount this candidate onto the existing deployment.
export async function readFlexiblePayment(client,{collection,codeHash,token,blockNumber}){
 if(!addr(collection)||!hash(codeHash)||!addr(token)||typeof blockNumber!=='bigint'||blockNumber<=0n)throw Error('Unverified candidate');
 if(await client.getChainId()!==8453)throw Error('Wrong chain');
 const code=await client.getBytecode({address:collection,blockNumber});
 if(!code||!eq(keccak256(code),codeHash))throw Error('Wrong candidate runtime');
 const read=(functionName,args=[])=>client.readContract({address:collection,abi:flexibleAbi,functionName,args,blockNumber});
 const [owner,creator,key,p]=await Promise.all([read('owner'),read('CREATOR'),read('KEY'),read('payments',[token])]);
 if(!eq(owner,CREATOR_ADDRESS)||!eq(creator,CREATOR_ADDRESS)||!eq(key,KEY_ADDRESS))throw Error('Unexpected ownership');
 return {token,enabled:p[0],prices:{blind:p[1],regional:p[2],direct:p[3]},blockNumber};
}
export function displayFlexiblePrice(atoms,decimals){return formatUnits(atoms,decimals);}

const commonFields=[['payer','address'],['recipient','address'],['paymentToken','address']];
const tailFields=[['basePrice','uint256'],['stakedKeys','uint256'],['stakeBlock','uint256'],['issuedAt','uint256'],['deadline','uint256'],['nonce','uint256'],['verifierVersion','uint256']];
export function flexibleTypedData(collection,mode,message){
 if(!addr(collection)||!Object.hasOwn(FLEXIBLE_MODES,mode))throw Error('Invalid flexible quote domain');
 const direct=mode==='direct',primaryType=direct?'MintQuote':'RandomMintQuote';
 const fields=[...commonFields,direct?['tokenId','uint256']:['region','bytes32'],...tailFields,...(direct?[['metadataHash','bytes32']]:[])].map(([name,type])=>({name,type}));
 return {domain:{name:'ISLANDS Flexible Mint',version:'2',chainId:8453,verifyingContract:collection},types:{[primaryType]:fields},primaryType,message};
}
export function flexibleDiscountPrice(basePrice,stake){
 if(typeof basePrice!=='bigint'||basePrice<100n||basePrice>=2n**128n||typeof stake!=='bigint'||stake<0n||stake>=2n**256n)throw Error('Invalid verified price or stake');
 const bps=stake>=50n?2500n:stake>=30n?2000n:stake>=15n?1500n:stake>=5n?1000n:stake>=1n?500n:0n;
 return basePrice*(10000n-bps)/10000n;
}
// Unsigned exact-payment call construction; no wallet interaction.
export function encodeFlexibleMint({mode,paymentToken,recipient,price,tokenId,metadataHash,region,quote,signature,entropyFee=0n}){
 if(!Object.hasOwn(FLEXIBLE_MODES,mode)||!addr(paymentToken)||!addr(recipient)||typeof price!=='bigint'||price<=0n||price>=2n**128n)throw Error('Invalid mint');
 const direct=mode==='direct';
 if(direct&&(!hash(metadataHash)||typeof tokenId!=='bigint'||tokenId<1n||entropyFee!==0n))throw Error('Invalid direct mint');
 if(!direct&&(!/^0x[0-9a-f]{64}$/i.test(region||'')||(mode==='blind')!==/^0x0+$/.test(region)||typeof entropyFee!=='bigint'||entropyFee<0n))throw Error('Invalid random mint');
 let functionName,args;
 if(quote){
  if(!eq(quote.paymentToken,paymentToken)||!eq(quote.recipient,recipient)||!/^0x[0-9a-f]{130}$/i.test(signature||'')||flexibleDiscountPrice(quote.basePrice,quote.stakedKeys)!==price||(direct?(quote.tokenId!==tokenId||!eq(quote.metadataHash,metadataHash)):!eq(quote.region,region)))throw Error('Quote does not match purchase');
  functionName=direct?'mintWithStakingQuote':'requestRandomMintWithQuote';args=[quote,signature,price];
 }else{
  functionName=direct?'mintWithToken':'requestRandomMint';
  args=direct?[tokenId,paymentToken,price,metadataHash,recipient]:[paymentToken,region,recipient,price];
 }
 return {data:encodeFunctionData({abi:flexibleAbi,functionName,args}),value:entropyFee};
}
