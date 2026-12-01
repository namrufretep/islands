// Independent review package, not an automatic signing or submission service.
import {createHash} from 'node:crypto';
import {encodeFunctionData,parseAbi,keccak256,toHex,zeroAddress} from 'viem';
import {buildRewardEvidence} from './reward-evidence.js';
import {CREATOR_ADDRESS} from '../src/launch-config.js';
const abi=parseAbi(['function finalize(uint256 id,address[5] ranked,bytes32 evidenceHash)']);
const address=s=>{if(typeof s!=='string'||!/^0x[0-9a-f]{40}$/i.test(s)||s.toLowerCase()===zeroAddress)throw Error('Invalid address');return s.toLowerCase();};
const hash=s=>{if(typeof s!=='string'||!/^0x[0-9a-f]{64}$/i.test(s))throw Error('Invalid hash');return s.toLowerCase();};
export function loadVerifierPolicy(bytes,expectedSha256){
 if(!Buffer.isBuffer(bytes)||!/^([0-9a-f]{64})$/.test(expectedSha256??'')||createHash('sha256').update(bytes).digest('hex')!==expectedSha256)throw Error('Approved verifier policy digest mismatch');
 const p=JSON.parse(bytes.toString());
 if(p.version!==1||p.rankingRule!=='paid_artworks_v1'||p.chainId!==8453||p.status!=='approved_independently_reviewed'||!Array.isArray(p.excluded))throw Error('Policy not approved');
 const collection=address(p.collection),pool=address(p.pool),verifier=address(p.verifier);
 if(verifier!==CREATOR_ADDRESS.toLowerCase()||new Set([collection,pool,verifier]).size!==3)throw Error('Verifier or contract identity conflict');
 if(typeof p.deploymentBlock!=='string'||!/^\d+$/.test(p.deploymentBlock)||BigInt(p.deploymentBlock)<1n)throw Error('Invalid deployment block');
 return {collection,pool,verifier,collectionCodeHash:hash(p.collectionCodeHash),poolCodeHash:hash(p.poolCodeHash),deploymentBlock:p.deploymentBlock,excluded:[...new Set(p.excluded.map(address))].sort(),policySha256:expectedSha256};
}
export function reviewRewardPackage(p,round,published,recomputed){
 if(typeof round!=='string'||!/^([1-9][0-9]*)$/.test(round))throw Error('Invalid round');
 if(!published?.evidence||!recomputed?.evidence||JSON.stringify(published)!==JSON.stringify(recomputed))throw Error('Independent evidence mismatch');
 const {evidence:e,evidenceHash}=recomputed;
 if(hash(evidenceHash)!==keccak256(toHex(JSON.stringify(e))))throw Error('Evidence hash mismatch');
 if(e.version!==3||e.chainId!==8453||e.round!==round||e.collection!==p.collection||e.pool!==p.pool||e.verifier!==p.verifier||e.creator!==CREATOR_ADDRESS.toLowerCase()||e.collectionCodeHash!==p.collectionCodeHash||e.poolCodeHash!==p.poolCodeHash||e.deploymentBlock!==p.deploymentBlock)throw Error('Evidence does not match approved policy');
 const excluded=[...new Set([e.creator,p.collection,p.pool,...p.excluded])].sort();
 if(JSON.stringify(e.exclusions)!==JSON.stringify(excluded))throw Error('Exclusion policy mismatch');
 if(!Array.isArray(e.ranked)||e.ranked.length!==5)throw Error('Invalid winners');
 const winners=e.ranked.filter(x=>x!==zeroAddress).map(address);
 if(new Set(winners).size!==winners.length||winners.some(x=>excluded.includes(x))||JSON.stringify([...winners,...Array(5-winners.length).fill(zeroAddress)])!==JSON.stringify(e.ranked))throw Error('Ineligible winner or nontrailing empty slot');
 const funds=BigInt(e.funds);if(funds<0n)throw Error('Invalid round funds');
 const shares=[60n,25n,10n,3n,2n];
 const allocation=e.ranked.map((winner,i)=>({rank:i+1,winner,amountAtoms:String(winner===zeroAddress?0n:funds*shares[i]/100n)}));
 const carry=funds-allocation.reduce((n,r)=>n+BigInt(r.amountAtoms),0n);
 return {status:'unsigned_review_only',chainId:8453,policySha256:p.policySha256,evidenceHash,round,verifier:p.verifier,snapshotBlock:e.close,allocation,carryAtoms:carry.toString(),transaction:{to:p.pool,value:'0',data:encodeFunctionData({abi,functionName:'finalize',args:[BigInt(round),e.ranked,evidenceHash]})}};
}
export async function independentlyReviewRound({clients,policy,round,published}){
 const recomputed=await buildRewardEvidence({...policy,clients,round,allowFinalized:false});
 return reviewRewardPackage(policy,round,published,recomputed);
}
