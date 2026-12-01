// Read-only discovery. Do not print API credentials, raw headers or unreviewed full responses.
const root='https://basefriend.tech/api/public/basefriend/v1/';
const key=process.env.BASEFRIEND_APP_API_KEY;
for(const path of ['config','markets?type=creator&q=namrufretep&limit=5']){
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
 }catch(e){console.log(path.split('?')[0],'unavailable');}
}
