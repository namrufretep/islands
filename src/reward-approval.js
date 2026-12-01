import {keccak256,toHex,zeroAddress} from 'viem';
import {rankTransfers} from '../server/reward-evidence.js';
import {CREATOR_ADDRESS} from './launch-config.js';
const addr=x=>typeof x==='string'&&/^0x[0-9a-f]{40}$/i.test(x);
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const uint=x=>{if(typeof x!=='string'||!/^\d{1,78}$/.test(x)||BigInt(x)>=2n**256n)throw Error('Invalid integer');return BigInt(x);};
export function validateApprovalBundle(bundle,config,policyDigest){
 const {evidence:e,evidenceHash,review}=bundle??{};
 if(!e||!review||!/^([0-9a-f]{64})$/.test(policyDigest||'')||review.policySha256!==policyDigest||review.status!=='unsigned_review_only'||review.chainId!==8453)throw Error('Reviewed policy is missing or differs.');
 if(e.version!==2||e.chainId!==8453||!same(e.collection,config.collection)||!same(e.pool,config.pool)||!same(e.collectionCodeHash,config.codeHash)||!same(e.poolCodeHash,config.poolCodeHash)||!same(e.creator,CREATOR_ADDRESS)||!same(e.verifier,CREATOR_ADDRESS)||!same(review.verifier,CREATOR_ADDRESS)||review.round!==e.round||review.snapshotBlock!==e.close)throw Error('Evidence identity mismatch.');
 if(keccak256(toHex(JSON.stringify(e)))!==evidenceHash||review.evidenceHash!==evidenceHash)throw Error('Evidence hash mismatch.');
 const round=uint(e.round),close=uint(e.close),funds=uint(e.funds);
 if(round===0n||close===0n||!Array.isArray(e.logs)||!Array.isArray(e.paidTokenIds)||!Array.isArray(e.exclusions)||!Array.isArray(e.ranked)||e.ranked.length!==5||!e.exclusions.every(addr))throw Error('Incomplete evidence.');
 for(const required of [CREATOR_ADDRESS,config.collection,config.pool])if(!e.exclusions.some(a=>same(a,required)))throw Error('Required exclusion missing.');
 const paid=new Set(e.paidTokenIds);
 if(paid.size!==e.paidTokenIds.length||BigInt(paid.size)!==uint(e.paid)||uint(e.paid)<round*100n)throw Error('Incomplete paid history.');
 const ranking=rankTransfers(e.logs,e.exclusions,paid);
 if(BigInt(ranking.mintedCount)!==uint(e.issued)||e.logs.some(l=>uint(l.block)>close))throw Error('Incomplete snapshot.');
 const winners=[...ranking.ranked,...Array(5-ranking.ranked.length).fill(zeroAddress)];
 if(JSON.stringify(winners)!==JSON.stringify(e.ranked))throw Error('Reconstructed ranking mismatch.');
 const shares=[60n,25n,10n,3n,2n];
 const allocation=winners.map((winner,i)=>({rank:i+1,winner,amountAtoms:String(winner===zeroAddress?0n:funds*shares[i]/100n)}));
 const carry=funds-allocation.reduce((n,r)=>n+BigInt(r.amountAtoms),0n);
 if(JSON.stringify(allocation)!==JSON.stringify(review.allocation)||review.carryAtoms!==String(carry))throw Error('Allocation mismatch.');
 return {round,close,funds,winners,allocation,carry,evidenceHash,blockHash:e.blockHash};
}
