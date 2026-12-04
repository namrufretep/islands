// Public, read-only retrieval of already generated evidence. No expensive chain scans per request.
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET')return res.status(405).end();
 const round=req.query?.round;
 if(typeof round!=='string'||!/^([1-9][0-9]{0,8})$/.test(round))return res.status(400).json({error:'Invalid round.'});
 if(process.env.ISLANDS_REWARD_EVIDENCE_ENABLED!=='true')return res.status(503).json({error:'Reward evidence not enabled yet.'});
 try{
  const origin=new URL(process.env.ISLANDS_REWARD_STORAGE_URL);
  const pool=process.env.ISLANDS_REWARD_POOL;
  if(origin.protocol!=='https:'||origin.username||origin.password||origin.search||origin.hash||origin.pathname!=='/'||!/^0x[0-9a-f]{40}$/i.test(pool||''))throw Error('Invalid storage configuration');
  const upstream=await fetch(origin.origin+'/storage/v1/object/public/reward-evidence/'+pool.toLowerCase()+'/round-'+round+'.json',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
  if(upstream.status===404||upstream.status===400)return res.status(404).json({error:'Verified round evidence has not been published yet.'});
  if(!upstream.ok)throw Error('Storage unavailable');
  const reader=upstream.body.getReader(),parts=[];let total=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>3000000)throw Error('Evidence too large');parts.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
  const bundle=JSON.parse(Buffer.concat(parts).toString('utf8'));
  if(bundle?.evidence?.round!==round||bundle.evidence.pool!==pool.toLowerCase()||bundle.review?.status!=='unsigned_review_only'||typeof bundle.policyText!=='string')throw Error('Invalid evidence bundle');
  return res.status(200).json(bundle);
 }catch{return res.status(502).json({error:'Verified evidence unavailable.'});}
}
