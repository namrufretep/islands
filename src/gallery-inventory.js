// Public collection membership requires confirmed issuance, not a preview/status label.
export const hasVerifiedMint=edition=>edition?.chain?.verified===true&&edition.chain.minted===true;
export function galleryInventory(published,previews,{administrator=false}={}){
 const editions=administrator?[...previews,...published]:published.filter(hasVerifiedMint);
 return [...new Map(editions.map(edition=>[edition.id,edition])).values()].sort((a,b)=>a.id.localeCompare(b.id,'en',{numeric:true}));
}

// Prepared artwork and confirmed NFT issuance are deliberately separate totals.
export function inventoryCounts(previews,published){
 const count=editions=>({editions:new Set(editions.map(e=>e.id)).size,islands:new Set(editions.map(e=>e.islandId)).size});
 return {prepared:count(previews),minted:count(published.filter(hasVerifiedMint))};
}
