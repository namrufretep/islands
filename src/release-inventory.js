import {parseAbi,keccak256,stringToHex,zeroAddress,zeroHash,isAddress,encodeFunctionData} from 'viem';
import {MINT_REGIONS} from './mint-regions.js';

const hash=s=>keccak256(stringToHex(s));
const requireState=(ok,message)=>{if(!ok)throw Error(message);};
export const releaseAbi=parseAbi([
 'function registerIslandBatch((uint256 islandId,bytes32 region,bytes32 northImageSha256,bytes32 southImageSha256)[] batch)',
 'function registerEdition(uint256,bool,string,bytes32)',
 'function setEditionRegion(uint256,bytes32)',
 'function setRandomEligibility(uint256,bool)',
 'function setMintOffer(uint256,string)',
 'function issue(address,uint256,string)',
 'function editions(uint256) view returns (bytes32,bytes32)',
 'function editionRegion(uint256) view returns (bytes32)',
 'function randomEligible(uint256) view returns (bool)',
 'function reservedEdition(uint256) view returns (bool)',
 'function mintOffers(uint256) view returns (bool,string)',
 'function ownerOf(uint256) view returns (address)'
]);
const auctionAbi=parseAbi([
 'function islandFor(uint64) view returns (uint256)',
 'function lots(uint256) view returns (uint64,uint64,uint64,bool,address,uint256)'
]);
export function variants(item){
 return [false,true].map(south=>({
  south,token:BigInt(item.id)*2n-(south?0n:1n),image:south?item.south:item.north,
  uri:'https://islands-kappa.vercel.app/nft/'+String(item.id).padStart(6,'0')+(south?'-S':'-N')+'.json'
 }));
}
// Each snapshot yields a single next call. Never queue a listing behind registration.
export function planRelease(items,state){
 const {paid,random,pending,now,escrow}=state;
 requireState(paid===false&&random===false&&pending===0n,'Close both mint switches and clear pending draws.');
 requireState(items.length&&isAddress(escrow)&&escrow!==zeroAddress&&typeof now==='bigint','Missing release or auction configuration.');
 const rows=[],batch=[],register=[],list=[],publish=[],ids=new Set(),geoIds=new Set();
 const action=(functionName,...args)=>({functionName,args});
 for(const item of items){
  const {id,geoId}=item,region=hash(item.region);
  requireState(Number.isSafeInteger(id)&&id>529&&id<=999999&&!ids.has(id)&&typeof geoId==='bigint'&&geoId>0n&&geoId<2n**64n&&!geoIds.has(geoId)&&MINT_REGIONS.includes(item.region),'Invalid or duplicate island mapping.');
  ids.add(id);geoIds.add(geoId);
  const mapped=state.mapping[geoId],bound=mapped===BigInt(id);
  requireState(bound||mapped===0n,'Unexpected auction mapping.');
  const pair=variants(item);
  const fresh=!bound&&pair.every(v=>state.tokens[v.token]?.metadata===zeroHash);
  for(const v of pair){
   const {token,uri,image,south}=v,t=state.tokens[token];
   requireState(/^0x[0-9a-f]{64}$/.test(image)&&image!==zeroHash&&t?.locked===false,'Invalid image hash or locked edition.');
   const [geo,deadline,end,closed,bidder,price]=t.lot;
   const reserved=price>0n,registered=t.metadata!==zeroHash;
   requireState(geo===(bound?geoId:0n)&&!closed&&isAddress(bidder)&&(reserved?bound&&price>=210000n&&price%10000n===0n&&bidder!==zeroAddress:price===0n&&bidder===zeroAddress&&end===0n),'Auction mismatch or closed lot. Review manually.');
   requireState(!reserved||end>0n||deadline>now,'Delivery expired. Review refunds.');
   requireState(registered?t.metadata===hash(uri)&&t.image===image:t.image===zeroHash&&!t.listed&&!t.eligible&&t.region===zeroHash&&end===0n,'Unexpected edition data.');
   let status='Register separately';
   if(!registered){
    if(fresh)status='Register in batch';
    else register.push(action('registerEdition',BigInt(id),south,uri,image));
   }else if(reserved){
    requireState(!t.listed&&!t.eligible&&t.region===zeroHash,'Reserved artwork exposed to public mint.');
    if(end===0n){publish.push(action('issue',escrow,token,uri));status='Publish to auction';}
    else{
     requireState(t.owner?.toLowerCase()===escrow.toLowerCase(),'Auction ownership mismatch.');
     status='Published';
    }
   }else{
    requireState((t.region===zeroHash||t.region===region)&&(!t.eligible||t.region===region)&&(!t.listed||(t.eligible&&t.offer===uri)),'Invalid public listing.');
    if(t.listed)status='Listed';
    else{
     status='Prepare public listing';
     list.push(t.region===zeroHash?action('setEditionRegion',token,region):!t.eligible?action('setRandomEligibility',token,true):action('setMintOffer',token,uri));
    }
   }
   rows.push({...v,id,status,price,end,reserved});
  }
  if(fresh)batch.push([BigInt(id),region,item.north,item.south]);
 }
 const next=register[0]|| (batch.length?action('registerIslandBatch',batch.slice(0,16)):null)||list[0]||publish[0]||null;
 if(next)next.data=encodeFunctionData({abi:releaseAbi,...next});
 return {rows,next};
}

// Caller must supply a reviewed manifest and pinned deployment. No browser input.
export async function inspectRelease(client,collection,pin,items,creator){
 const b=await client.getBlock(),blockNumber=b.number;
 const code=await client.getCode({address:pin.address,blockNumber});
 requireState(await client.getChainId()===8453&&code&&keccak256(code)===pin.codeHash,'Auction deployment mismatch.');
 const read=(name,arg)=>client.readContract({address:pin.address,abi:auctionAbi,functionName:name,args:[arg],blockNumber});
 const nft=(functionName,args=[])=>client.readContract({address:collection,abi:releaseAbi,args,functionName,blockNumber});
 const control=parseAbi(['function owner() view returns (address)','function keyMintEnabled() view returns (bool)','function randomMintEnabled() view returns (bool)','function pendingDraws() view returns (uint256)']);
 const [owner,paid,random,pending]=await Promise.all(['owner','keyMintEnabled','randomMintEnabled','pendingDraws'].map(functionName=>client.readContract({address:collection,abi:control,functionName,blockNumber})));
 requireState(owner.toLowerCase()===creator.toLowerCase(),'Unexpected owner.');
 const mapping={},tokens={};
 for(const item of items){
  mapping[item.geoId]=await read('islandFor',item.geoId);
  for(const {token} of variants(item)){
   const [lot,[metadata,image],region,eligible,locked,[listed,offer]]=await Promise.all([read('lots',token),...['editions','editionRegion','randomEligible','reservedEdition','mintOffers'].map(n=>nft(n,[token]))]);
   tokens[token]={lot,metadata,image,region,eligible,locked,listed,offer,owner:lot[2]?await nft('ownerOf',[token]):null};
  }
 }
 const plan=planRelease(items,{paid,random,pending,now:b.timestamp,escrow:pin.address,mapping,tokens});
 if(plan.next)await client.simulateContract({account:creator,address:collection,abi:releaseAbi,functionName:plan.next.functionName,args:plan.next.args,blockNumber});
 requireState((await client.getBlock({blockNumber})).hash===b.hash,'Base block changed. Refresh.');
 return {...plan,blockNumber};
}
