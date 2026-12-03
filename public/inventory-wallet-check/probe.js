const CREATOR='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1';
const BASE='0x2105';
const deadline=async (fn,ms)=>{
 let timer;try{return await Promise.race([Promise.resolve().then(fn),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Read-only wallet query timed out')),ms);})]);}finally{clearTimeout(timer);}
};
export async function inspectBatchCapability(provider,{timeout=12000}={}){
 if(!provider?.request)throw Error('Open in MetaMask in-app browser.');
 const request=(method,params)=>deadline(()=>provider.request({method,...(params?{params}:{})}),timeout);
 const chain=await request('eth_chainId');
 if(typeof chain!=='string'||!/^0x[0-9a-f]+$/i.test(chain)||BigInt(chain)!==8453n)throw Error('Select Base Mainnet.');
 const accounts=await request('eth_accounts');
 if(accounts?.[0]?.toLowerCase()!==CREATOR)throw Error('Connect the creator account to this site in MetaMask first.');
 let c;
 try{c=await request('wallet_getCapabilities',[accounts[0],[BASE]]);}catch(e){return {status:'unavailable',atomic:false,reason:'Capability query failed or unavailable. No atomic support assumed.'};}
 const status=c?.[BASE]?.atomic?.status;
 if(status==='supported')return {status,atomic:true,reason:'Wallet advertises existing atomic batch support. A reviewed pilot is still required.'};
 if(status==='ready')return {status,atomic:false,reason:'May require an account upgrade or delegation; none has been requested.'};
 if(status==='unsupported')return {status,atomic:false,reason:'Atomic batching is not supported by this wallet.'};
 return {status:'unknown',atomic:false,reason:'No existing atomic support verified.'};
}