// Proposed reward policy arithmetic only. Not a payment or ranking authority.
export const REWARD_ROUND_PAID_MINTS=100;
export const REWARD_POOL_BPS=1500n;
export const REWARD_SHARES_BPS=Object.freeze([6000n,2500n,1000n,300n,200n]);
function atoms(value){if(typeof value!=='bigint'||value<0n)throw Error('Nonnegative token atoms required');return value;}
export function proposedMintSplit(paidAtoms){const total=atoms(paidAtoms),pool=total*REWARD_POOL_BPS/10000n;return {creator:total-pool,pool};}
export function proposedPoolShares(poolAtoms,eligibleCount=5){const total=atoms(poolAtoms);if(!Number.isSafeInteger(eligibleCount)||eligibleCount<0||eligibleCount>5)throw Error('Invalid eligible count');const prizes=REWARD_SHARES_BPS.slice(0,eligibleCount).map(bps=>total*bps/10000n);return {prizes,carry:total-prizes.reduce((a,b)=>a+b,0n)};}
