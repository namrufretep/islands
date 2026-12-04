// Future batches only. Wallet-generated ID, durable local lock, no automatic retry.
export function normalizeBatchId(result){
 const a=typeof result==='object'&&result!==null?result.id:undefined;
 const b=typeof result==='object'&&result!==null?result.batchId:undefined;
 if(a!==undefined&&b!==undefined&&a!==b)throw Error('Conflicting wallet batch IDs; reconcile transaction history.');
 const id=a??b;
 if(typeof id!=='string'||!id.trim()||id.length>8194||/[\u0000-\u0020\u007f]/.test(id))throw Error('Unrecognized wallet response; do not retry.');
 return id;
}
export async function submitReviewedGroup({provider,storage,lockKey,request,confirmed,preflight}){
 if(confirmed!==true||typeof preflight!=='function')throw Error('Explicit confirmation and live preflight required');
 if(storage.getItem(lockKey))throw Error('Previous attempt exists; reconcile before continuing.');
 if(request.method!=='wallet_sendCalls'||request.params?.length!==1)throw Error('Wrong request');
 const p=request.params[0];
 if(p.version!=='2.0.0'||p.atomicRequired!==true||p.chainId!=='0x2105'||p.from!=='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1'||p.id!==undefined||!p.calls?.length||p.calls.some(c=>c.to!=='0x2121444f90756f6de90098d361294083522435a9'||c.value!=='0x0'||!/^0x[0-9a-f]+$/i.test(c.data)))throw Error('Unexpected request');
 await preflight(request);
 if(storage.getItem(lockKey))throw Error('Previous attempt exists; reconcile before continuing.');
 storage.setItem(lockKey,JSON.stringify({status:'request_pending'}));
 try{
  const result=await provider.request(request);
  const id=normalizeBatchId(result);
  storage.setItem(lockKey,JSON.stringify({status:'submitted',id}));
  return id;
 }catch(e){if(Number(e?.code)===4001)storage.removeItem(lockKey);throw e;}
}
