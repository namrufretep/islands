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

export function ownedEditions(published,account){if(!/^0x[0-9a-f]{40}$/i.test(account||''))return [];return galleryInventory(published,[]).filter(e=>e.chain.ownedBy?.toLowerCase()===account.toLowerCase());}
