import {CREATOR_ADDRESS,MAINNET_CHAIN_ID} from './launch-config.js';
const BASE_HEX='0x'+MAINNET_CHAIN_ID.toString(16);
// Read-only capability probe. Never request an upgrade, signature or transaction.
export async function inspectRegistrationBatchCapability(provider){
 if(!provider||typeof provider.request!=='function')throw Error('Wallet provider required');
 const chain=await provider.request({method:'eth_chainId'});
 if(typeof chain!=='string'||!/^0x[0-9a-f]+$/i.test(chain)||BigInt(chain)!==BigInt(MAINNET_CHAIN_ID))throw Error('Base Mainnet required');
 const accounts=await provider.request({method:'eth_accounts'});
 if(!Array.isArray(accounts)||accounts[0]?.toLowerCase()!==CREATOR_ADDRESS.toLowerCase())throw Error('Connect the creator account first');
 let capabilities;
 try{capabilities=await provider.request({method:'wallet_getCapabilities',params:[accounts[0],[BASE_HEX]]});}
 catch(e){return {status:'unavailable',atomic:false,reason:'Capability query failed; do not assume batch support'};}
 const status=capabilities?.[BASE_HEX]?.atomic?.status;
 // "ready" can require a new delegation/upgrade. Never initiate it.
 return {status:['supported','ready','unsupported'].includes(status)?status:'unknown',atomic:status==='supported',
  reason:status==='supported'?'Wallet advertises atomic batches; pilot still required':
    'No existing atomic support verified; no upgrade or transaction requested'};
}
