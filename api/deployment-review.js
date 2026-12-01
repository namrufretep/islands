import {createHash} from 'node:crypto';
import {candidate} from '../server/deployment-candidate.js';
const owner='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1';
const expected='6b585c041f7812695a738fa28f7d4eae5a1db29e034852b7a99446e3b11a3e68';
export async function inspectBase(rpc){
 if(candidate.from.toLowerCase()!==owner||candidate.chainId!==8453||createHash('sha256').update(Buffer.from(candidate.data.slice(2),'hex')).digest('hex')!==expected)throw Error('Candidate integrity failed');
 if(BigInt(await rpc('eth_chainId'))!==8453n)throw Error('Wrong network');
 const balance=BigInt(await rpc('eth_getBalance',[owner,'latest']));
 const gas=BigInt(await rpc('eth_estimateGas',[{from:owner,data:candidate.data,value:'0x0'}]));
 const price=BigInt(await rpc('eth_gasPrice'));
 if(balance<0n||gas<=0n||price<=0n)throw Error('Invalid estimate');
 return {address:owner,chainId:8453,balanceWei:String(balance),gasUnits:String(gas),executionFeeWei:String(gas*price),checkedAt:new Date().toISOString(),readOnly:true};
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).end();}
 for(const url of [process.env.ISLANDS_BASE_RPC_A||'https://mainnet.base.org',process.env.ISLANDS_BASE_RPC_B||'https://base-rpc.publicnode.com']){
  try{const rpc=async(method,params=[])=>{const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(6000)});if(!r.ok)throw Error('RPC unavailable');const j=await r.json();if(j.error||j.result==null)throw Error('RPC call failed');return j.result;};return res.status(200).json(await inspectBase(rpc));}catch{}
 }
 return res.status(503).json({error:'Base read-only check unavailable. No transaction sent.'});
}
