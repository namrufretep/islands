// Only called from a user-initiated connection or checkout review; never while sending a transaction.
export async function ensureBase(request,onStatus=()=>{}){
 if(BigInt(await request({method:'eth_chainId'}))===8453n)return;
 onStatus('Switching to Base… Confirm the network change in your wallet if prompted.');
 const params=[{chainId:'0x2105'}];
 try{await request({method:'wallet_switchEthereumChain',params});}
 catch(e){
  const code=e?.code??e?.data?.originalError?.code;
  if(Number(code)!==4902&&Number(e?.data?.originalError?.code)!==4902)throw e;
  await request({method:'wallet_addEthereumChain',params:[{chainId:'0x2105',chainName:'Base',nativeCurrency:{name:'Ether',symbol:'ETH',decimals:18},rpcUrls:['https://mainnet.base.org'],blockExplorerUrls:['https://basescan.org']}]});
  if(BigInt(await request({method:'eth_chainId'}))!==8453n)await request({method:'wallet_switchEthereumChain',params});
 }
 if(BigInt(await request({method:'eth_chainId'}))!==8453n)throw Error('Base network was not selected. Confirm the network change and try again.');
}
