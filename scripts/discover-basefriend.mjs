// Read-only discovery. Do not print API credentials, raw headers or unreviewed full responses.
const root='https://basefriend.tech/api/public/basefriend/v1/';
const key=process.env.BASEFRIEND_APP_API_KEY;
for(const path of ['config','markets?type=creator&q=namrufretep&limit=5','wallet?wallet=0xfc5708cb64604dcf6f62de5d63a051ed577e10c1']){
 try{
  const res=await fetch(root+path,{headers:key?{Authorization:'Bearer '+key}:{},signal:AbortSignal.timeout(20000)});
  console.log(path.split('?')[0],'HTTP',res.status);
  if(!res.ok)continue;
  const data=(await res.json()).data;
  // Only print nonsecret public address / ABI / market identity fields; skip unexpected values.
  const allowed=/^(chainId|chain_id|address|contractAddress|contract_address|marketId|market_id|id|type|username|fid|creatorFid|creatorAddress|creator_address|name|stateMutability|inputs|outputs|internalType|abi|contract|contracts|markets|items|tokenId|token_id|keyAddress|key_address|stakingContract|staking_contract)$/i;
  const scrub=(x,depth=0)=>{
   if(depth>10)return null;
   if(Array.isArray(x))return x.slice(0,200).map(v=>scrub(v,depth+1));
   if(x&&typeof x==='object')return Object.fromEntries(Object.entries(x).filter(([k])=>allowed.test(k)).map(([k,v])=>[k,scrub(v,depth+1)]));
   if(typeof x==='string')return x.slice(0,256);
   if(typeof x==='number'||typeof x==='boolean')return x;
   return null;
  };
  console.log(JSON.stringify(scrub(data)));
  if(path==='config'){
   const visit=(x,p='data',depth=0)=>{
    if(depth>6||!x||typeof x!=='object'||Array.isArray(x))return;
    for(const [k,v] of Object.entries(x)){
     if(/secret|api.?key|password|credential|authorization|auth.?token|private.?key/i.test(k))continue;
     const field=p+'.'+k;
     if(typeof v==='string'&&/^0x[0-9a-fA-F]{40}$/.test(v)&&/address|contract|market|settlement|token/i.test(field))console.log('Public address',field,v);
     else if(v&&typeof v==='object'&&!Array.isArray(v))visit(v,field,depth+1);
     else if(typeof v==='number'||typeof v==='boolean')console.log('Config field',field,v);
     else if(!Array.isArray(v))console.log('Config key',field);
    }
   };visit(data);
  }
  if(path.startsWith('wallet?')){
   const items=data?.items;
   if(Array.isArray(items))for(const item of items.filter(x=>String(x.tokenId)==='163'||String(x.username).toLowerCase()==='namrufretep'))console.log('Public creator position',JSON.stringify({id:item.id,tokenId:item.tokenId,type:item.type,liquidKeys:item.liquidKeys,stakedKeys:item.stakedKeys,unlockedKeys:item.unlockedKeys}));
  }
 }catch(e){console.log(path.split('?')[0],'unavailable');}
}
