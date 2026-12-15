// Public ERC-8021 schema 0 attribution, supplied by the ISLANDS owner.
export const BUILDER_CODE='bc_fy087ly3';
export const BUILDER_DATA_SUFFIX='0x62635f66793038376c79330b0080218021802180218021802180218021';
// Attribute new USDC paid mint requests only, not owner issuance, approvals,
// claims, refunds, or administrative transactions. No change to payment terms.
export function paidMintCalldata(config,plan){
 if(!config?.usdcMint||plan.action!=='mint')return plan.data;
 if(!/^0x(?:[0-9a-f]{2}){4,}$/i.test(plan.data))throw Error('Invalid mint calldata');
 if(plan.data.toLowerCase().endsWith(BUILDER_DATA_SUFFIX.slice(2)))throw Error('Mint attribution already present');
 return plan.data+BUILDER_DATA_SUFFIX.slice(2);
}
// EIP-5792 wallets append the suffix to the outer operation. Do not duplicate
// it on individual calls; optional keeps unsupported wallet checkout working.
export function paidBatchAttribution(config){
 return config?.usdcMint?{capabilities:{dataSuffix:{value:BUILDER_DATA_SUFFIX,optional:true}}}:{};
}
