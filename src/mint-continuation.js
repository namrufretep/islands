// Only continue an explicitly reviewed approval into the exact same purchase.
export function assertMintContinuation(reviewed,next,snapshot){
 if(reviewed?.p?.action!=='approve'||next?.action!=='mint'||typeof reviewed.p.price!=='bigint'||reviewed.p.price<=0n||next.price!==reviewed.p.price||snapshot.allowance!==next.price||snapshot.fee!==reviewed.fee||next.value!==reviewed.fee||snapshot.metadataHash!==reviewed.metadataHash)throw Error('Price, fee, edition or allowance changed. Review mint again.');
 if(snapshot.asset?.address?.toLowerCase()!==reviewed.paymentToken?.toLowerCase()||snapshot.account?.toLowerCase()!==reviewed.wallet?.address?.toLowerCase()||next.to?.toLowerCase()!==snapshot.collection?.toLowerCase())throw Error('Wallet or payment identity changed. Review again.');
 if(snapshot.selection?.mode!==reviewed.selection?.mode||snapshot.selection?.tokenId!==reviewed.selection?.tokenId||snapshot.selection?.region!==reviewed.selection?.region)throw Error('Mint selection changed. Review again.');
 return true;
}
