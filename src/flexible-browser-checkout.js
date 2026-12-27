import {isAddress,zeroAddress,keccak256,stringToHex,parseAbi,encodeFunctionData,verifyTypedData,formatUnits} from 'viem';
import {CREATOR_ADDRESS,KEY_ADDRESS} from './launch-config.js';
import {flexibleAbi,FLEXIBLE_MODES,flexibleTypedData,flexibleDiscountPrice,encodeFlexibleMint} from './flexible-checkout.js';
import {allowanceAction} from './key-checkout.js';
import {ownerReadOnlyConfig,ownerDirectConfig,ownerAllModesConfig} from './flexible-owner-release.js';
import {usdcOwnerConfig,checkoutAssets,assertUsdcImplementation} from './usdc-payment.js';
import {randomMintBlockReason} from './random-queue.js';

const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const addr=v=>typeof v==='string'&&isAddress(v)&&!same(v,zeroAddress);
const hash=v=>typeof v==='string'&&/^0x[0-9a-f]{64}$/i.test(v)&&!/^0x0+$/.test(v);
const uint=v=>{if(typeof v!=='string'||!/^\d{1,78}$/.test(v)||BigInt(v)>=2n**256n)throw Error('Invalid quote integer');return BigInt(v);};
export const flexibleTokenAbi=parseAbi(['function decimals() view returns (uint8)','function balanceOf(address) view returns (uint256)','function allowance(address,address) view returns (uint256)','function approve(address,uint256) returns (bool)']);
const poolAbi=parseAbi(['function collection() view returns (address)','function creator() view returns (address)','function contribution(uint256) view returns (uint256)']);
export function flexibleBrowserConfig(env={}){
 if(env.VITE_ISLANDS_RELEASE_MODE!=='live'||env.VITE_ISLANDS_FLEXIBLE_REVIEW_ENABLED!=='true'||env.VITE_ISLANDS_KEY_CHECKOUT_ENABLED==='true')return null;
 try{
  const c=JSON.parse(env.VITE_ISLANDS_FLEXIBLE_DEPLOYMENT_JSON||'null');
  if(c?.ownerAuthorization){
   if(env.VITE_ISLANDS_FLEXIBLE_SECURITY_APPROVED!=='false'||env.VITE_ISLANDS_FLEXIBLE_RECOVERY_APPROVED!=='false'||env.VITE_ISLANDS_KEY_CHECKOUT_ENABLED!=='false')return null;
   if(c.ownerAuthorization.stage==='all-modes'){
    const owner=env.VITE_ISLANDS_FLEXIBLE_TRANSACTIONS_ENABLED==='true'&&env.VITE_ISLANDS_FLEXIBLE_OWNER_DIRECT_ENABLED==='false'&&env.VITE_ISLANDS_FLEXIBLE_OWNER_ALL_MODES_ENABLED==='true'&&env.VITE_ISLANDS_FLEXIBLE_OWNER_RECOVERY_ENABLED==='true'?ownerAllModesConfig(c):null;
    if(env.VITE_ISLANDS_USDC_MINT_ENABLED==='true')return usdcOwnerConfig(owner);
    return owner?{...owner,ownerQuotes:env.VITE_ISLANDS_FLEXIBLE_OWNER_QUOTES_ENABLED==='true'}:null;
   }
   if(env.VITE_ISLANDS_FLEXIBLE_OWNER_ALL_MODES_ENABLED==='true'||env.VITE_ISLANDS_FLEXIBLE_OWNER_RECOVERY_ENABLED==='true'||env.VITE_ISLANDS_FLEXIBLE_OWNER_QUOTES_ENABLED==='true')return null;
   if(c.ownerAuthorization.stage==='direct-only')return env.VITE_ISLANDS_FLEXIBLE_TRANSACTIONS_ENABLED==='true'&&env.VITE_ISLANDS_FLEXIBLE_OWNER_DIRECT_ENABLED==='true'?ownerDirectConfig(c):null;
   if(env.VITE_ISLANDS_FLEXIBLE_TRANSACTIONS_ENABLED!=='false'||env.VITE_ISLANDS_FLEXIBLE_OWNER_DIRECT_ENABLED==='true')return null;
   return ownerReadOnlyConfig(c);
  }
  if(env.VITE_ISLANDS_FLEXIBLE_SECURITY_APPROVED!=='true')return null;
  if(!c||c.chainId!==8453||c.reviewed!==true||!addr(c.collection)||!addr(c.pool)||same(c.collection,c.pool)||[c.collection,c.pool].some(a=>same(a,CREATOR_ADDRESS)||same(a,KEY_ADDRESS))||!hash(c.collectionCodeHash)||!hash(c.poolCodeHash)||!Array.isArray(c.assets)||c.assets.length<1||c.assets.length>3)return null;
  if(c.assets.some(a=>!addr(a.address)||same(a.address,c.collection)||same(a.address,c.pool)||!hash(a.codeHash)||a.reviewed!==true||!Number.isInteger(a.decimals)||a.decimals<0||a.decimals>36||typeof a.label!=='string'||!/^[A-Za-z0-9$._-]{1,16}$/.test(a.label)))return null;
  if(new Set(c.assets.map(a=>a.address.toLowerCase())).size!==c.assets.length||!c.assets.some(a=>same(a.address,KEY_ADDRESS)&&a.decimals===18&&a.label==='$KEY')||new Set(c.assets.map(a=>a.label.toLowerCase())).size!==c.assets.length)return null;
  return {...c,transactions:env.VITE_ISLANDS_FLEXIBLE_TRANSACTIONS_ENABLED==='true'&&env.VITE_ISLANDS_FLEXIBLE_RECOVERY_APPROVED==='true'};
 }catch{return null;}
}
export async function readFlexibleSnapshot(client,{config,account,selection,paymentToken}){
 if(!addr(account))throw Error('Connect a valid purchase wallet');
 if(same(account,CREATOR_ADDRESS))throw Error('The creator payout wallet cannot buy its own islands. Connect a different wallet to purchase.');
 if(same(account,config.collection)||same(account,config.pool)||!Object.hasOwn(FLEXIBLE_MODES,selection.mode))throw Error('Invalid purchase selection');
 if(config.ownerDirectOnly&&selection.mode!=='direct')throw Error('Only Destination direct mint is enabled in the initial release');
 const asset=checkoutAssets(config).find(a=>same(a.address,paymentToken));if(!asset)throw Error('Unknown or legacy-only payment asset');
 if(await client.getChainId()!==8453)throw Error('Wrong chain');
 const block=await client.getBlock();if(typeof block.number!=='bigint'||!hash(block.hash))throw Error('Invalid Base block');
 const blockNumber=block.number,read=(address,abi,functionName,args=[])=>client.readContract({address,abi,functionName,args,blockNumber});
 const cr=(name,args=[])=>read(config.collection,flexibleAbi,name,args),tr=(name,args=[])=>read(asset.address,flexibleTokenAbi,name,args),pr=(name,args=[])=>read(config.pool,poolAbi,name,args);
 for(const [address,expected] of [[config.collection,config.collectionCodeHash],[config.pool,config.poolCodeHash],[asset.address,asset.codeHash]]){
  const code=await client.getBytecode({address,blockNumber});if(!code||code==='0x'||!same(keccak256(code),expected))throw Error('Contract identity changed');
 }
 if(config.usdcMint)await assertUsdcImplementation(client,asset,blockNumber);
 const [owner,creator,key,pool,enabled,pc,po,share,decimals,payment,verifier,version,nonce,balance,allowance,basePrice]=await Promise.all([
 cr('owner'),cr('CREATOR'),cr('KEY'),cr('rewardPool'),cr('keyMintEnabled'),pr('collection'),pr('creator'),pr('contribution',[100n]),tr('decimals'),cr('payments',[asset.address]),cr('discountVerifier'),cr('verifierVersion'),cr('quoteNonces',[account]),tr('balanceOf',[account]),tr('allowance',[account,config.collection]),cr('priceForStake',[asset.address,FLEXIBLE_MODES[selection.mode],0n])]);
 if(!same(owner,CREATOR_ADDRESS)||!same(creator,CREATOR_ADDRESS)||!same(key,KEY_ADDRESS)||!same(pool,config.pool)||!same(pc,config.collection)||!same(po,CREATOR_ADDRESS)||(typeof share!=='bigint'||share<0n||share>100n)||decimals!==asset.decimals||payment[0]!==true||basePrice!==payment[FLEXIBLE_MODES[selection.mode]+1]||basePrice<100n||basePrice>=2n**128n)throw Error('Payment or reward configuration mismatch');
 if(enabled!==true)throw Error('Mint is closed');
 if(config.ownerDirectOnly&&(await cr('randomMintEnabled')!==false||await cr('pendingDraws')!==0n||share!==15n))throw Error('Direct-only launch policy changed');
 if(config.ownerAllModes&&share!==15n)throw Error('Owner launch reward policy changed');
 let metadataHash,fee=0n;
 if(selection.mode==='direct'){
  const [offer,edition]=await Promise.all([cr('mintOffers',[selection.tokenId]),cr('editions',[selection.tokenId])]);
  const uri='https://islands-kappa.vercel.app/nft/'+selection.editionId+'.json';metadataHash=keccak256(stringToHex(uri));
  if(!offer[0]||offer[1]!==uri||!same(metadataHash,edition[0]))throw Error('Edition unavailable or metadata changed');
 }else{
  const [active,count,pending,entropyFee,totalPending,admissionClosesAt]=await Promise.all([cr('randomMintEnabled'),cr('availableInPool',[selection.region]),cr('pendingDrawForPayer',[account]),cr('entropyFee'),cr('pendingDraws'),cr('admissionClosesAt')]);
  const reason=randomMintBlockReason({active,count,pending,totalPending,admissionClosesAt,now:block.timestamp});if(reason)throw Error(reason);fee=entropyFee;
 }
 const final=await client.getBlock({blockNumber});if(!same(final.hash,block.hash))throw Error('Base snapshot reorganized');
 return {account,collection:config.collection,asset,selection,basePrice,verifier,version,nonce,balance,allowance,metadataHash,fee,blockNumber,now:block.timestamp};
}
export async function validateFlexibleBrowserQuote(payload,s){
 const q=payload?.quote;
 if(payload?.mode!==s.selection.mode||payload.chainId!==8453||!same(payload.verifyingContract,s.collection)||!addr(s.verifier)||!/^0x[0-9a-f]{130}$/i.test(payload.signature||'')||!same(q?.payer,s.account)||!same(q.recipient,s.account)||!same(q.paymentToken,s.asset.address))throw Error('Quote identity mismatch');
 const message={payer:s.account,recipient:s.account,paymentToken:s.asset.address,...Object.fromEntries(['basePrice','stakedKeys','stakeBlock','issuedAt','deadline','nonce','verifierVersion'].map(k=>[k,uint(q[k])]))};
 if(message.basePrice!==s.basePrice||message.nonce!==s.nonce||message.verifierVersion!==s.version||message.issuedAt>s.now||message.deadline<=s.now+5n||message.deadline-message.issuedAt>90n||message.stakeBlock===0n||message.stakeBlock>s.blockNumber||s.blockNumber-message.stakeBlock>300n)throw Error('Stale or changed quote');
 if(s.selection.mode==='direct'){
  if(uint(q.tokenId)!==s.selection.tokenId||!same(q.metadataHash,s.metadataHash))throw Error('Quote edition mismatch');
  Object.assign(message,{tokenId:s.selection.tokenId,metadataHash:s.metadataHash});
 }else{
  if(!same(q.region,s.selection.region))throw Error('Quote region mismatch');message.region=s.selection.region;
 }
 const price=flexibleDiscountPrice(s.basePrice,message.stakedKeys);
 if(uint(payload.price)!==price||!await verifyTypedData({...flexibleTypedData(s.collection,s.selection.mode,message),address:s.verifier,signature:payload.signature}))throw Error('Invalid quote signature or price');
 return {message,signature:payload.signature,price};
}
// Read-only transaction plan: no approvals, wallet prompts or broadcasts.
export function planFlexibleCheckout(s,signed=null){
 const price=signed?.price??s.basePrice;
 if(typeof price!=='bigint'||price<=0n||s.balance<price)throw Error('Insufficient token balance');
 const action=allowanceAction(s.allowance,price);
 if(action!=='mint')return {action,price,to:s.asset.address,value:0n,data:encodeFunctionData({abi:flexibleTokenAbi,functionName:'approve',args:[s.collection,action==='reset'?0n:price]})};
 return {action,price,to:s.collection,...encodeFlexibleMint({mode:s.selection.mode,paymentToken:s.asset.address,recipient:s.account,price,tokenId:s.selection.tokenId,metadataHash:s.metadataHash,region:s.selection.region,quote:signed?.message,signature:signed?.signature,entropyFee:s.fee})};
}
export function flexibleReviewText(s,p,signed){return (signed?String(signed.message.stakedKeys)+' verified staked BaseFriend Keys · ':'Full price · ')+formatUnits(p.price,s.asset.decimals)+' '+s.asset.label+(s.fee>0n?' + '+formatUnits(s.fee,18)+' ETH randomness fee':'')+' + network gas. Wallet: '+s.account+'. Token: '+s.asset.address+'. Collection: '+s.collection+'.';}
