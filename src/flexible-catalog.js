import {readAwaitingClaims} from './awaiting-claims.js';
import {createPublicClient,http,fallback,formatUnits,parseAbi,keccak256,stringToHex} from 'viem';
import {base} from 'viem/chains';
import {readMintHistory} from './mint-provenance.js';
import {MINT_REGIONS} from './mint-regions.js';
import {MAINNET_RPC,KEY_ADDRESS,canonicalTokenId} from './launch-config.js';
import {FLEXIBLE_DEFAULT_KEY,FLEXIBLE_MODES,flexibleDiscountPrice,flexibleAbi} from './flexible-checkout.js';
import {assertRecoveryDeployment} from './flexible-recovery.js';
import {assertUsdcImplementation} from './usdc-payment.js';
import {isRandomQueueBlocked} from './random-queue.js';
const eq=(a,b)=>a?.toLowerCase()===b?.toLowerCase();
export function proposedKeyPrice(mode,keys=0){return flexibleDiscountPrice(FLEXIBLE_DEFAULT_KEY[mode],BigInt(keys));}
export async function readFlexibleCatalog(client,config){
 const block=await client.getBlock();
 const read=await assertRecoveryDeployment(client,config,block.number);
 const cr=(name,args=[])=>read(config.collection,flexibleAbi,name,args);
 const [open,randomOpen,available]=await Promise.all([cr('keyMintEnabled'),cr('randomMintEnabled'),cr('availableInPool',['0x'+'00'.repeat(32)])]);
 if(config.usdcMint)await assertUsdcImplementation(client,config.mintAsset,block.number);
 const assets=await Promise.all(config.assets.map(async a=>{
  const p=await cr('payments',[a.address]);
  if(p[0]&&p.slice(1).some(n=>typeof n!=='bigint'||n<100n))throw Error('Invalid payment configuration');
  return {...a,enabled:p[0],prices:Object.fromEntries(Object.keys(FLEXIBLE_MODES).map(m=>[m,p[FLEXIBLE_MODES[m]+1]]))};
 }));
 if(!eq((await client.getBlock({blockNumber:block.number})).hash,block.hash))throw Error('Catalog snapshot changed');
 return {block:block.number,open,randomOpen,available,assets};
}
// Every offered edition must be in the actual collection and match its canonical URI.
export async function readFlexibleAvailability(client,config,{editionIds,regions}){
 const block=await client.getBlock();
 const read=await assertRecoveryDeployment(client,config,block.number);
 const ids=[...new Set(editionIds)];
 if(ids.length>20000||regions.length>2000)throw Error('Inventory scan exceeds limit');
 const cr=(name,args=[])=>read(config.collection,flexibleAbi,name,args);
 const listed=new Set(),registered=new Set(),ownership=new Map();
 for(let i=0;i<ids.length;i+=40){
  const chunk=ids.slice(i,i+40),calls=chunk.flatMap(id=>['mintOffers','editions'].map(functionName=>({address:config.collection,abi:flexibleAbi,functionName,args:[BigInt(canonicalTokenId(id))]})));
  const results=await client.multicall({contracts:calls,allowFailure:false,blockNumber:block.number});
  for(let j=0;j<chunk.length;j++){
   const offer=results[j*2],edition=results[j*2+1],id=chunk[j],uri='https://islands-kappa.vercel.app/nft/'+id+'.json';
   if(eq(edition[0],keccak256(stringToHex(uri)))){registered.add(id);if(offer[0]===true&&offer[1]===uri)listed.add(id);}
  }
 }
 // A listed offer cannot be issued. Verify ownerOf for all registered unlisted slots.
 const ownerAbi=parseAbi(['function ownerOf(uint256) view returns(address)','function issuedCount() view returns(uint256)','error ERC721NonexistentToken(uint256)']);
 const candidates=[...registered].filter(id=>!listed.has(id));
 for(let i=0;i<candidates.length;i+=40){
  const chunk=candidates.slice(i,i+40),results=await client.multicall({contracts:chunk.map(id=>({address:config.collection,abi:ownerAbi,functionName:'ownerOf',args:[BigInt(canonicalTokenId(id))]})),allowFailure:true,blockNumber:block.number});
  results.forEach((v,j)=>{if(v.status==='success'&&/^0x[0-9a-f]{40}$/i.test(v.result)&&!/^0x0{40}$/i.test(v.result))ownership.set(chunk[j],v.result.toLowerCase());});
 }
 const issued=await read(config.collection,ownerAbi,'issuedCount');
 if(BigInt(ownership.size)!==issued)throw Error('Confirmed issuance count does not reconcile with canonical ownership scan');
 const awaitingClaim=await readAwaitingClaims(client,config.collection,block.number,candidates.filter(id=>!ownership.has(id)).map(id=>BigInt(canonicalTokenId(id))));
 const counts=Object.create(null);
 const unique=[...new Set(regions)];
 for(let i=0;i<unique.length;i+=40){const chunk=unique.slice(i,i+40);const values=await client.multicall({contracts:chunk.map(region=>({address:config.collection,abi:flexibleAbi,functionName:'availableInPool',args:[keccak256(stringToHex(region))]})),allowFailure:false,blockNumber:block.number});chunk.forEach((region,j)=>{counts[region]=values[j];});}
 const [open,randomOpen,pending,admission,globalAvailable]=await Promise.all([cr('keyMintEnabled'),cr('randomMintEnabled'),cr('pendingDraws'),cr('admissionClosesAt'),cr('availableInPool',['0x'+'00'.repeat(32)])]);
 assertRegionalTotal(counts,globalAvailable);
 const randomQueueBlocked=isRandomQueueBlocked(pending,admission,block.timestamp);
 const admissible=open&&randomOpen&&!randomQueueBlocked;
 const requestable=Object.fromEntries(Object.entries(counts).map(([region,count])=>[region,admissible&&count>pending?count-pending:0n]));
 if(!eq((await client.getBlock({blockNumber:block.number})).hash,block.hash))throw Error('Inventory snapshot changed');
 return {listed,ownership,awaitingClaim,counts,requestable,open,randomOpen,randomQueueBlocked,pending,globalAvailable,block:block.number};
}
export function assertRegionalTotal(counts,globalAvailable){
 if(typeof globalAvailable!=='bigint'||Object.values(counts).some(n=>typeof n!=='bigint'||n<0n)||Object.values(counts).reduce((a,b)=>a+b,0n)!==globalAvailable)throw Error('Regional pools do not reconcile with global inventory');
}
export function validateRegionCatalog(c,total){
 if(c?.version!==1||c.total!==total||!Array.isArray(c.regions)||!c.regions.length||c.regions.length>2000)throw Error('Invalid region catalog');
 const seen=new Set();let sum=0;
 for(const {label,preparedEditions} of c.regions){
  if(typeof label!=='string'||!label.trim()||label!==label.trim()||label.length>100||seen.has(label)||!Number.isSafeInteger(preparedEditions)||preparedEditions<2||preparedEditions%2!==0)throw Error('Invalid region entry');
  seen.add(label);sum+=preparedEditions;
 }
 if(sum!==total)throw Error('Region total mismatch');return c.regions;
}
export function mountFlexibleCatalog(root,config,{editionIds=[],regions=[],onAvailability=()=>{},onRegions=()=>{},onPrices=()=>{},onProvenance=()=>{}}={}){
 if(!root||!config)return;
 const client=createPublicClient({chain:base,transport:fallback([http(MAINNET_RPC,{retryCount:0,timeout:10000}),http('https://base.publicnode.com',{retryCount:0,timeout:10000})],{retryCount:1})});
 root.innerHTML='<h3>Current mint prices &amp; availability</h3><button type="button" class="outline">Refresh onchain prices</button><p role="status" aria-live="polite"></p>';
 const button=root.querySelector('button'),status=root.querySelector('[role=status]');
 button.onclick=async()=>{button.disabled=true;status.textContent='Checking Base…';onAvailability(null);let pricesRead=false;
  try{const c=await readFlexibleCatalog(client,config);pricesRead=true;onPrices(c.assets);
   const response=await fetch('/launch/region-catalog.json',{cache:'no-store'});if(!response.ok)throw Error('Region catalog unavailable');
   const canonical=validateRegionCatalog(await response.json(),editionIds.length);
   if(canonical.length!==MINT_REGIONS.length||canonical.some((r,i)=>r.label!==MINT_REGIONS[i]))throw Error('Unexpected expedition pool policy');
   onRegions(canonical);
   const inventory=await readFlexibleAvailability(client,config,{editionIds,regions:canonical.map(r=>r.label)});
   onAvailability(inventory);
   void readMintHistory(client,config,inventory).then(records=>onProvenance(inventory,records)).catch(()=>{});
   status.textContent=(inventory.open?'Contract mint enabled':'Contract mint closed')+' · '+inventory.globalAvailable+' editions in shared random inventory · '+(inventory.randomOpen?(inventory.randomQueueBlocked?'random temporarily blocked · shared queue awaiting settlement':'random enabled'):'random closed')+' · '+c.assets.filter(a=>a.enabled).map(a=>a.label+': '+Object.entries(a.prices).map(([m,p])=>m+' '+formatUnits(p,a.decimals)).join(' / ')).join(' | ')+' · '+inventory.listed.size+' verified direct offers · Inventory block '+inventory.block+' · Price block '+c.block+'. Exact purchase and discount verified at checkout.';
  }catch(e){onAvailability(null,e);if(!pricesRead)onPrices([]);status.textContent='Live catalog unavailable: '+(e.shortMessage||e.message);}
  finally{button.disabled=false;}
 };void button.onclick();
}
