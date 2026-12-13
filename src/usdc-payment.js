import {keccak256,formatUnits} from 'viem';
import {OWNER_RELEASE_PIN as p,ownerReadOnlyConfig} from './flexible-owner-release.js';
// Verified at finalized Base block 69639522 by two independent RPC endpoints.
// USDC is upgradeable: fail closed for new purchases if the implementation changes.
export const USDC_ASSET=Object.freeze({
 address:'0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
 codeHash:'0xa6705a10bb756b5dea144591118be77d7af0c3eee3bf2dfe2583dcb0364fefab',
 decimals:6,label:'USDC',reviewed:false
});
export const USDC_IMPLEMENTATION=Object.freeze({
 slot:'0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3',
 address:'0x2ce6311ddae708829bc0784c967b7d77d19fd779',
 codeHash:'0x11b75a237997ab8328f65b2d5a55c10f0346d0a175741ed42ddf4f2c66b9e873'
});
export const USDC_INITIAL_PRICES=Object.freeze({blind:70000n,regional:130000n,direct:190000n});
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
export function usdcOwnerConfig(owner){
 if(!owner?.ownerAllModes||owner.authorization!=='owner-operated-all-modes'||owner.assets.length!==1)return null;
 return {...owner,assets:[...owner.assets,USDC_ASSET],mintAsset:USDC_ASSET,ownerQuotes:false,usdcMint:true};
}
// Explicit USDC preview is read-only, even if other preview variables are absent.
export function usdcReadOnlyPreview(env={}){
 if(env.VITE_ISLANDS_USDC_MINT_ENABLED!=='true'||env.VITE_ISLANDS_RELEASE_MODE==='live')return null;
 const raw={chainId:p.chainId,collection:p.collection,pool:p.pool,collectionCodeHash:p.collectionCodeHash,poolCodeHash:p.poolCodeHash,assets:[{...p.asset,reviewed:false}],reviewed:false,ownerAuthorization:{mode:'owner-operated-v1',stage:'read-only',externalAudit:false,evidence:p.evidence}};
 const c=ownerReadOnlyConfig(raw);
 return {...c,assets:[...c.assets,USDC_ASSET],mintAsset:USDC_ASSET,usdcMint:true,usdcPreview:true,ownerQuotes:false,checkoutTransactions:false,recoveryTransactions:false};
}
export function checkoutAssets(config){return config.mintAsset?[config.mintAsset]:config.assets;}
export function mintPriceText(n,asset){return formatUnits(n,asset.decimals)+' '+asset.label;}
export async function assertUsdcImplementation(client,asset,blockNumber){
 if(!same(asset?.address,USDC_ASSET.address))return;
 const [proxy,slot,impl]=await Promise.all([
  client.getBytecode({address:USDC_ASSET.address,blockNumber}),
  client.getStorageAt({address:USDC_ASSET.address,slot:USDC_IMPLEMENTATION.slot,blockNumber}),
  client.getBytecode({address:USDC_IMPLEMENTATION.address,blockNumber})
 ]);
 if(!proxy||!same(keccak256(proxy),USDC_ASSET.codeHash)||!/^0x[0-9a-f]{64}$/i.test(slot||'')||!same(slot,'0x'+'0'.repeat(24)+USDC_IMPLEMENTATION.address.slice(2))||!impl||!same(keccak256(impl),USDC_IMPLEMENTATION.codeHash))throw Error('USDC contract changed. New purchases paused until reviewed.');
}
