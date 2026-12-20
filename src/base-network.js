import {withTimeout} from './wallet-connection.js';

const BASE_CHAIN_ID=8453n;
const switchParams=[{chainId:'0x2105'}];
const unknownChain=e=>[e?.code,e?.data?.originalError?.code].some(code=>Number(code)===4902);
const errorCodes=e=>[e?.code,e?.data?.originalError?.code].map(Number);
function networkError(error){
 const codes=errorCodes(error);
 if(codes.includes(4001))return Error('Base network switch rejected. No mint or approval requested. Review again when ready.',{cause:error});
 if(codes.includes(-32002))return Error('A wallet network request is already open. Complete or cancel it, then review again.',{cause:error});
 if(codes.includes(4200)||codes.includes(4900)||codes.includes(4901)||codes.includes(-32601))return Error('This wallet cannot switch automatically. Select Base mainnet in your wallet, then review again.',{cause:error});
 return error;
}
// Only called from a user-initiated connection or checkout review; never while sending a transaction.
export async function ensureBase(request,onStatus=()=>{},{readTimeout=6000,promptTimeout=60000}={}){
 const call=(args,timeout,message)=>withTimeout(Promise.resolve().then(()=>request(args)),timeout,message);
 const chain=async()=>{
  const result=await call({method:'eth_chainId'},readTimeout,'Wallet network lookup timed out. Check your wallet and review again.');
  try{return BigInt(result);}catch{throw Error('Wallet network could not be verified. Select Base mainnet in your wallet, then review again.');}
 };
 const prompt=(method,params)=>call({method,params},promptTimeout,'Wallet network request timed out. Check or cancel the open wallet prompt before reviewing again.');
 if(await chain()===BASE_CHAIN_ID)return;
 onStatus('Switching to Base… Confirm the network change in your wallet if prompted.');
 try{
  try{await prompt('wallet_switchEthereumChain',switchParams);}
  catch(e){
   if(!unknownChain(e))throw e;
   await prompt('wallet_addEthereumChain',[{chainId:'0x2105',chainName:'Base',nativeCurrency:{name:'Ether',symbol:'ETH',decimals:18},rpcUrls:['https://mainnet.base.org'],blockExplorerUrls:['https://basescan.org']}]);
   if(await chain()!==BASE_CHAIN_ID)await prompt('wallet_switchEthereumChain',switchParams);
  }
  if(await chain()!==BASE_CHAIN_ID)throw Error('Base network was not selected. Confirm the network change and try again.');
 }catch(e){throw networkError(e);}
}
