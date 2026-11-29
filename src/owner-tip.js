// Owner tips are direct transfers on Base, never token approvals or mint calls.
export const BASE_CHAIN_ID=8453n;
export const KEY_TOKEN='0xb0ca1e094a1779018b194ac6151ece8d6f05db07';
const address=/^0x[0-9a-f]{40}$/i;
export function parseTipAmount(raw,decimals){
 const text=String(raw).trim();
 if(!Number.isInteger(decimals)||decimals<0||decimals>36||text.length>90||!/^\d+(?:\.\d+)?$/.test(text))throw Error('Enter a positive amount using a decimal point.');
 const [whole,fraction='']=text.split('.');
 if(fraction.length>decimals)throw Error('Too many decimal places.');
 const units=BigInt(whole)*10n**BigInt(decimals)+BigInt((fraction.padEnd(decimals,'0')||'0'));
 if(units<=0n||units>=2n**256n)throw Error('Enter a valid positive amount.');
 return units;
}
export function buildTipTransaction({asset,amount,decimals=18,from,recipient}){
 if(!address.test(from)||!address.test(recipient))throw Error('Invalid wallet address.');
 if(asset!=='ETH'&&asset!=='KEY')throw Error('Unsupported asset.');
 const units=parseTipAmount(amount,asset==='ETH'?18:decimals);
 if(asset==='ETH')return {from,to:recipient,value:'0x'+units.toString(16)};
 return {from,to:KEY_TOKEN,value:'0x0',data:'0xa9059cbb'+recipient.slice(2).toLowerCase().padStart(64,'0')+units.toString(16).padStart(64,'0')};
}
export async function sendOwnerTip(provider,{asset,amount,recipient}){
 if(!provider?.request)throw Error('Connect your wallet first, then reopen Tip the owner.');
 if(BigInt(await provider.request({method:'eth_chainId'}))!==BASE_CHAIN_ID)throw Error('Switch your wallet to Base (mainnet), then try again.');
 const accounts=await provider.request({method:'eth_accounts'});
 const from=accounts?.[0];
 if(!address.test(from??''))throw Error('Connect your wallet first, then reopen Tip the owner.');
 let decimals=18;
 if(asset==='KEY'){
  const result=await provider.request({method:'eth_call',params:[{to:KEY_TOKEN,data:'0x313ce567'},'latest']});
  if(!/^0x[0-9a-f]{64}$/i.test(result??''))throw Error('Could not verify KEY token decimals.');
  decimals=Number(BigInt(result));
 }
 const tx=buildTipTransaction({asset,amount,decimals,from,recipient});
 if(BigInt(await provider.request({method:'eth_chainId'}))!==BASE_CHAIN_ID)throw Error('Network changed. Switch to Base and try again.');
 const current=await provider.request({method:'eth_accounts'});
 if(current?.[0]?.toLowerCase()!==from.toLowerCase())throw Error('Wallet changed. Please try again.');
 const hash=await provider.request({method:'eth_sendTransaction',params:[tx]});
 if(!/^0x[0-9a-f]{64}$/i.test(hash??''))throw Error('Wallet did not return a transaction hash. Check your wallet before retrying.');
 return hash;
}
