// Exact EIP-5792 pilot request preparation. No wallet submission or upgrade.
import {exactPilotCalls,verifyPilotCalls} from './pilot.js';
export const OWNER='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1';
export async function buildPilotRequest(sha){
 const calls=exactPilotCalls();
 await verifyPilotCalls(calls,sha);
 return Object.freeze({method:'wallet_sendCalls',params:Object.freeze([Object.freeze({version:'2.0.0',from:OWNER,chainId:'0x2105',atomicRequired:true,calls})])});
}
export function inspectPilotBatchStatus(result){
 if(result?.chainId!=='0x2105'||result.atomic!==true)return {status:'unverified',hashes:[]};
 if(result.status===100)return {status:'pending',hashes:[]};
 if(result.status!==200)return {status:'failed_or_unknown',hashes:[]};
 const receipts=result.receipts;
 if(!Array.isArray(receipts)||receipts.length===0||receipts.some(r=>r.status!=='0x1'||!/^0x[0-9a-f]{64}$/i.test(r.transactionHash)))return {status:'unverified',hashes:[]};
 return {status:'reported_success_requires_dual_rpc_verification',hashes:[...new Set(receipts.map(r=>r.transactionHash.toLowerCase()))]};
}
