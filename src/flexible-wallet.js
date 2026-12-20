import {ensureBase} from './base-network.js';

function assertConnected(wallet,getWallet){
 const current=getWallet();
 if(!wallet.provider||wallet.provider!==current?.provider||!wallet.address||
    wallet.address.toLowerCase()!==current.address?.toLowerCase()){
  throw Error('Wallet changed. Reconnect the intended account and review again.');
 }
}

// Submission, continuation and recovery only read the wallet. Never switch during a payment.
export async function assertFlexibleWallet(wallet,getWallet){
 assertConnected(wallet,getWallet);
 const [chain,accounts]=await Promise.all([
  wallet.provider.request({method:'eth_chainId'}),
  wallet.provider.request({method:'eth_accounts'})
 ]);
 assertConnected(wallet,getWallet);
 if(BigInt(chain)!==8453n)throw Error('Switch your wallet to Base mainnet and review again.');
 if(!Array.isArray(accounts)||!accounts[0])throw Error('No active wallet account. Unlock your wallet and reconnect to ISLANDS.');
 if(typeof accounts[0]!=='string'||accounts[0].toLowerCase()!==wallet.address.toLowerCase()){
  throw Error('The active wallet account differs from the connected address. Select the same account or reconnect to ISLANDS.');
 }
}

// Only the explicit price review may ask for a network change.
export async function prepareFlexibleWallet(wallet,getWallet,onStatus){
 assertConnected(wallet,getWallet);
 try{
  await ensureBase(request=>{
   assertConnected(wallet,getWallet);
   return wallet.provider.request(request);
  },onStatus);
 }catch(error){
  assertConnected(wallet,getWallet);
  const code=Number(error?.data?.originalError?.code??error?.code);
  if(code===4001)throw Error('Network change cancelled. Select Base mainnet to continue.',{cause:error});
  if(code===-32002)throw Error('A wallet request is already open. Check your wallet, then review again.',{cause:error});
  throw Error('Could not confirm Base mainnet. Select Base manually in your wallet, then review again.',{cause:error});
 }
 await assertFlexibleWallet(wallet,getWallet);
}
