import {createPublicClient,http,formatUnits,parseAbi,keccak256,stringToHex} from 'viem';
import {base} from 'viem/chains';
import {MAINNET_RPC,KEY_ADDRESS,canonicalTokenId} from './launch-config.js';
import {FLEXIBLE_DEFAULT_KEY,FLEXIBLE_MODES,flexibleDiscountPrice,flexibleAbi} from './flexible-checkout.js';
import {assertRecoveryDeployment} from './flexible-recovery.js';
const eq=(a,b)=>a?.toLowerCase()===b?.toLowerCase();
export function proposedKeyPrice(mode,keys=0){return flexibleDiscountPrice(FLEXIBLE_DEFAULT_KEY[mode],BigInt(keys));}
export async function readFlexibleCatalog(client,config){
 const block=await client.getBlock();
 const read=await assertRecoveryDeployment(client,config,block.number);
 const cr=(name,args=[])=>read(config.collection,flexibleAbi,name,args);
 const [open,randomOpen,available]=await Promise.all([cr('keyMintEnabled'),cr('randomMintEnabled'),cr('availableInPool',['0x'+'00'.repeat(32)])]);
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
 if(ids.length>20000||regions.length>250)throw Error('Inventory scan exceeds limit');
 const cr=(name,args=[])=>read(config.collection,flexibleAbi,name,args);
 const listed=new Set();
 for(let i=0;i<ids.length;i+=40){
  const chunk=ids.slice(i,i+40),calls=chunk.flatMap(id=>['mintOffers','editions'].map(functionName=>({address:config.collection,abi:flexibleAbi,functionName,args:[BigInt(canonicalTokenId(id))]})));
  const results=await client.multicall({contracts:calls,allowFailure:false,blockNumber:block.number});
  for(let j=0;j<chunk.length;j++){
   const offer=results[j*2],edition=results[j*2+1],id=chunk[j],uri='https://islands-kappa.vercel.app/nft/'+id+'.json';
   if(offer[0]===true&&offer[1]===uri&&eq(edition[0],keccak256(stringToHex(uri))))listed.add(id);
  }
 }
 const counts=Object.fromEntries(await Promise.all([...new Set(regions)].map(async region=>[region,await cr('availableInPool',[keccak256(stringToHex(region))])])));
 const [open,randomOpen]=await Promise.all([cr('keyMintEnabled'),cr('randomMintEnabled')]);
 if(!eq((await client.getBlock({blockNumber:block.number})).hash,block.hash))throw Error('Inventory snapshot changed');
 return {listed,counts,open,randomOpen,block:block.number};
}
export function mountFlexibleCatalog(root,config,{editionIds=[],regions=[],onAvailability=()=>{}}={}){
 if(!root||!config)return;
 const client=createPublicClient({chain:base,transport:http(MAINNET_RPC,{retryCount:1})});
 root.hidden=false;root.innerHTML='<h3>Current mint prices &amp; availability</h3><button type="button" class="outline">Refresh onchain prices</button><p role="status" aria-live="polite"></p>';
 const button=root.querySelector('button'),status=root.querySelector('[role=status]');
 button.onclick=async()=>{button.disabled=true;status.textContent='Checking Base…';onAvailability(null);
  try{const c=await readFlexibleCatalog(client,config);
   const inventory=await readFlexibleAvailability(client,config,{editionIds,regions});
   onAvailability(inventory);
   status.textContent=(c.open?'Contract mint enabled':'Contract mint closed')+' · '+c.available+' editions in shared random inventory · '+(c.randomOpen?'random enabled':'random closed')+' · '+c.assets.filter(a=>a.enabled).map(a=>a.label+': '+Object.entries(a.prices).map(([m,p])=>m+' '+formatUnits(p,a.decimals)).join(' / ')).join(' | ')+' · '+inventory.listed.size+' verified direct offers · Base block '+c.block+'. Exact purchase and discount verified at checkout.';
  }catch(e){onAvailability(null);status.textContent='Live catalog unavailable: '+(e.shortMessage||e.message);}
  finally{button.disabled=false;}
 };void button.onclick();
}
