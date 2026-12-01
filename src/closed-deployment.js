const OWNER='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1', COMMIT='d3f14ca471553aeb29facad807a073b58b3cce29', EXPECTED='6b585c041f7812695a738fa28f7d4eae5a1db29e034852b7a99446e3b11a3e68';
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
export function releaseApproved(g){return g?.status==='approved_for_closed_deployment'&&(g.independentReview==='passed'||(g.independentReview==='pending'&&g.closedDeploymentRiskAccepted===true&&g.reviewMode==='internal_pre_review_only'))&&g.ownerApproval==='approved'&&g.sourceCommit===COMMIT&&g.creationCodeSha256===EXPECTED&&typeof g.reviewReference==='string'&&g.reviewReference.trim().length>0&&g.publicMintApproved===false;}
export async function verifyCandidate(a,sha256){
 if(a?.status!=='unsigned_review_only'||a.sourceCommit!==COMMIT||a.chainId!==8453||!same(a.from,OWNER)||a.to!==null||a.value!=='0x0'||!/^0x[0-9a-f]{50292}$/i.test(a.data))throw Error('Candidate identity mismatch.');
 if(await sha256(Uint8Array.from(a.data.slice(2).match(/../g),v=>parseInt(v,16)))!==EXPECTED)throw Error('Candidate hash mismatch.');
 return {from:OWNER,data:a.data,value:'0x0'};
}
export async function prepareCreation(request,a,gate,sha256){
 if(!releaseApproved(gate))throw Error('Deployment blocked: closed-creation owner release required.');
 const tx=await verifyCandidate(a,sha256);
 if(!same((await request({method:'eth_accounts'}))?.[0],OWNER))throw Error('Select the administrator wallet.');
 if(BigInt(await request({method:'eth_chainId'}))!==8453n)throw Error('Select Base mainnet.');
 const gas=BigInt(await request({method:'eth_estimateGas',params:[tx]}));
 const price=BigInt(await request({method:'eth_gasPrice'}));
 const balance=BigInt(await request({method:'eth_getBalance',params:[OWNER,'latest']}));
 if(gas<=0n||price<=0n||balance<=gas*price)throw Error('Insufficient ETH for estimated execution fee; L1 fees are additional.');
 return {tx,gas,price,balance};
}
export async function requestCreation(request,prepared,gate,confirmed,lock){
 if(!confirmed||!releaseApproved(gate))throw Error('Explicit confirmation and release required.');
 if(!same((await request({method:'eth_accounts'}))?.[0],OWNER)||BigInt(await request({method:'eth_chainId'}))!==8453n)throw Error('Wallet or network changed.');
 if(lock.read())throw Error('Previous deployment attempt recorded. Do not retry until its status is verified.');
 // Record intent before requesting the wallet. Unknown failures must not trigger another send.
 lock.write({status:'wallet_request_pending',createdAt:new Date().toISOString()});
 try{
  const hash=await request({method:'eth_sendTransaction',params:[prepared.tx]});
  if(!/^0x[0-9a-f]{64}$/i.test(hash))throw Error('Unknown transaction result. Check wallet activity before retrying.');
  lock.write({status:'submitted',hash});
  return hash;
 }catch(e){if(Number(e?.code)===4001)lock.clear();throw e;}
}
