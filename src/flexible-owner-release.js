// Exact owner-operated read-only launch candidate, not an external audit.
// Owner direct checkout is explicitly unaudited; quote signing and recovery stay closed.
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
export const OWNER_RELEASE_PIN=Object.freeze({
 chainId:8453,collection:'0xa974c0e96393c6daf054fe0d7a9f16112eac0c8f',
 pool:'0x0f9cc51fe4d2196be5be4268a2f9bef55c3cc3ab',
 collectionCodeHash:'0xfd899dc024f83edb8a568f9ae85fa9202bf7a5fa8789837d4a7892c715265b45',
 poolCodeHash:'0xca9b18fa660d9f8ac46b39f683ed3a0b7ca92bfa56a9c23f6014fba719795c05',
 asset:Object.freeze({address:'0xb0ca1e094a1779018b194ac6151ece8d6f05db07',codeHash:'0xba51b1b04be09239826773340c718adef2daa97c73c1f4b6d358a8e0ce69190d',decimals:18,label:'$KEY'}),
 signer:'0x74276eeeb92f1bc63f3ae7289e4041c61ba781b4',
 evidence:'closed-47368149354/fork-47378830456'
});
export function ownerReadOnlyConfig(raw){
 const p=OWNER_RELEASE_PIN,a=raw?.ownerAuthorization;
 if(!raw||raw.chainId!==p.chainId||raw.reviewed!==false||a?.mode!=='owner-operated-v1'||a.stage!=='read-only'||a.externalAudit!==false||a.evidence!==p.evidence)return null;
 if(!['collection','pool','collectionCodeHash','poolCodeHash'].every(k=>same(raw[k],p[k])))return null;
 if(!Array.isArray(raw.assets)||raw.assets.length!==1)return null;
 const x=raw.assets[0];
 if(x?.reviewed!==false||!same(x.address,p.asset.address)||!same(x.codeHash,p.asset.codeHash)||x.decimals!==p.asset.decimals||x.label!==p.asset.label)return null;
 return {chainId:p.chainId,collection:p.collection,pool:p.pool,collectionCodeHash:p.collectionCodeHash,poolCodeHash:p.poolCodeHash,assets:[{...p.asset,reviewed:false}],reviewed:false,authorization:'owner-operated-read-only',externalAudit:false,transactions:false};
}

export const OWNER_DIRECT_EVIDENCE='closed-47398288391/fork-47378830456/royalty-47409332010';
export function ownerDirectConfig(raw){
 const a=raw?.ownerAuthorization;
 if(a?.stage!=='direct-only'||a.evidence!==OWNER_DIRECT_EVIDENCE)return null;
 const c=ownerReadOnlyConfig({...raw,ownerAuthorization:{...a,stage:'read-only',evidence:OWNER_RELEASE_PIN.evidence}});
 if(!c)return null;
 return {...c,authorization:'owner-operated-direct-only',ownerDirectOnly:true,checkoutTransactions:true,transactions:false};
}

// All-mode checkout is staged, never implicitly enabled by direct-only settings.
export function ownerAllModesConfig(raw){
 const a=raw?.ownerAuthorization;
 if(a?.stage!=='all-modes'||a.evidence!==OWNER_DIRECT_EVIDENCE)return null;
 const c=ownerDirectConfig({...raw,ownerAuthorization:{...a,stage:'direct-only'}});
 if(!c)return null;
 return {...c,authorization:'owner-operated-all-modes',ownerDirectOnly:false,ownerAllModes:true,recoveryTransactions:true,checkoutTransactions:true,transactions:false};
}

export const OWNER_STAKE_PIN=Object.freeze({chainId:8453,scope:'all-basefriend-markets',unit:'whole-staked-basefriend-keys',reviewed:false,contract:'0x2df05c3238f5d1edf8c03ff78698ff41b84f3997',codeHash:'0x864cc9ad53b338b82da1f7cab85ab0b3d5c8861acb422b6fec63cf36234f36a6',implementation:'0xcdf2dfae4459128dc6115c811783ad0a9a8dd83c',implementationCodeHash:'0xd1439b87c276e4d1876a7c52d085d672b70b633e2177183a27af729ec460c3ff'});
export function ownerStakeSourceMatches(raw){
 const p=OWNER_STAKE_PIN;
 return !!raw&&!Object.hasOwn(raw,'creator')&&!Object.hasOwn(raw,'tokenId')&&Object.entries(p).every(([k,val])=>typeof val==='string'?same(raw[k],val):raw[k]===val);
}
