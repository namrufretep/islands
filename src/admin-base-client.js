import {createPublicClient,fallback,http} from 'viem';
import {base} from 'viem/chains';
import {MAINNET_RPC} from './launch-config.js';

// Use the independent Base provider already used for the inventory review,
// with the official endpoint as a bounded fallback. All deployment, chain,
// block, simulation and wallet receipt checks remain in the activation flow.
export const ADMIN_BASE_RPC_URLS=Object.freeze(['https://base.publicnode.com',MAINNET_RPC]);
export function createAdminBaseClient(transportFor=http){
 const transports=ADMIN_BASE_RPC_URLS.map(url=>transportFor(url,{retryCount:0,timeout:8000}));
 return createPublicClient({chain:base,transport:fallback(transports,{retryCount:0})});
}
