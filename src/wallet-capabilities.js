import {withTimeout} from './wallet-connection.js';
// EIP-5792 permits omitting the optional chain list. Retry only invalid params.
// Never ask for an account upgrade or infer support from an ambiguous response.
export async function readBaseAtomicCapability(provider,account,timeout=4000){
 const read=params=>withTimeout(Promise.resolve().then(()=>provider.request({method:'wallet_getCapabilities',params})),timeout,'wallet_getCapabilities timed out');
 let c;
 try{c=await read([account,['0x2105']]);}
 catch(e){if(Number(e?.code)!==-32602)throw e;c=await read([account]);}
 const status=c?.['0x2105']?.atomic?.status;
 return ['supported','ready','unsupported'].includes(status)?status:'not-reported';
}
