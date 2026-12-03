import {createPublicClient,http,formatUnits,parseAbi} from 'viem';
import {base} from 'viem/chains';
import {MAINNET_RPC,KEY_ADDRESS} from './launch-config.js';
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
export function mountFlexibleCatalog(root,config){
 if(!root||!config)return;
 const client=createPublicClient({chain:base,transport:http(MAINNET_RPC,{retryCount:1})});
 root.hidden=false;root.innerHTML='<h3>Current mint prices &amp; availability</h3><button type="button" class="outline">Refresh onchain prices</button><p role="status" aria-live="polite"></p>';
 const button=root.querySelector('button'),status=root.querySelector('[role=status]');
 button.onclick=async()=>{button.disabled=true;status.textContent='Checking Base…';
  try{const c=await readFlexibleCatalog(client,config);
   status.textContent=(c.open?'Contract mint enabled':'Contract mint closed')+' · '+c.available+' editions in shared random inventory · '+(c.randomOpen?'random enabled':'random closed')+' · '+c.assets.filter(a=>a.enabled).map(a=>a.label+': '+Object.entries(a.prices).map(([m,p])=>m+' '+formatUnits(p,a.decimals)).join(' / ')).join(' | ')+' · Base block '+c.block+'. Exact purchase and discount verified at checkout.';
  }catch(e){status.textContent='Live catalog unavailable: '+(e.shortMessage||e.message);}
  finally{button.disabled=false;}
 };void button.onclick();
}
