// Public collection membership requires confirmed issuance, not a preview/status label.
export const hasVerifiedMint=edition=>edition?.chain?.verified===true&&edition.chain.minted===true;
const byId=(a,b)=>a.id.localeCompare(b.id,'en',{numeric:true});
const byName=(a,b)=>String(a.name||'').localeCompare(String(b.name||''),'en',{sensitivity:'base'})||byId(a,b);
const mintBlock=e=>hasVerifiedMint(e)&&/^[1-9]\d*$/.test(String(e.chain.mintBlock??''))?BigInt(e.chain.mintBlock):null;
const logIndex=e=>Number.isSafeInteger(e.chain?.mintLogIndex)&&e.chain.mintLogIndex>=0?e.chain.mintLogIndex:null;
export const hasMintOrder=e=>mintBlock(e)!==null;
function byMintOrder(a,b,oldest=false){
 const minted=Number(hasVerifiedMint(b))-Number(hasVerifiedMint(a));if(minted)return minted;
 const aBlock=mintBlock(a),bBlock=mintBlock(b);
 if(aBlock===null||bBlock===null)return aBlock===bBlock?byId(a,b):aBlock===null?1:-1;
 if(aBlock!==bBlock)return (aBlock>bBlock?-1:1)*(oldest?-1:1);
 const ai=logIndex(a),bi=logIndex(b);
 if(ai===null||bi===null)return ai===bi?byId(a,b):ai===null?1:-1;
 return (oldest?ai-bi:bi-ai)||byId(a,b);
}
export function galleryInventory(published,previews,{administrator=false,sort='recent'}={}){
 const editions=administrator?[...previews,...published]:published.filter(hasVerifiedMint);
 const unique=[...new Map(editions.map(edition=>[edition.id,edition])).values()];
 const compare=sort==='oldest'?(a,b)=>byMintOrder(a,b,true):sort==='name-asc'?byName:sort==='name-desc'?(a,b)=>-byName(a,b):sort==='id-asc'?byId:sort==='id-desc'?(a,b)=>-byId(a,b):byMintOrder;
 return unique.sort(compare);
}

// Prepared artwork and confirmed NFT issuance are deliberately separate totals.
export function inventoryCounts(previews,published){
 const count=editions=>({editions:new Set(editions.map(e=>e.id)).size,islands:new Set(editions.map(e=>e.islandId)).size});
 return {prepared:count(previews),minted:count(published.filter(hasVerifiedMint))};
}

export function ownedEditions(published,account){if(!/^0x[0-9a-f]{40}$/i.test(account||''))return [];return galleryInventory(published,[],{sort:'id-asc'}).filter(e=>e.chain.ownedBy?.toLowerCase()===account.toLowerCase());}
