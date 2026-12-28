// Only an allocated, unclaimed edition is reserved. A pending draw has no token yet.
export async function readAwaitingClaims(client,collection,blockNumber,tokenIds){
 const abi=[{type:'function',name:'reservedEdition',stateMutability:'view',inputs:[{type:'uint256'}],outputs:[{type:'bool'}]}];
 let count=0;
 try{
  for(let i=0;i<tokenIds.length;i+=40){
   const contracts=tokenIds.slice(i,i+40).map(id=>({address:collection,abi,functionName:'reservedEdition',args:[id]}));
   const flags=await client.multicall({contracts,blockNumber,allowFailure:false});
   if(flags.length!==contracts.length||flags.some(v=>typeof v!=='boolean'))return null;
   count+=flags.filter(Boolean).length;
  }
  return count;
 }catch{return null;}
}

export function claimCountLabel(inventory){
 return inventory?.awaitingClaim?.toLocaleString('en-US')??'—';
}
