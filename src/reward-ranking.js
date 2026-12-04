// Input must be a complete, independently verified end-of-block ownership snapshot.
import {collectorLeaderboard} from './leaderboards.js';
export function rewardRanking(editions,{excluded=[]}={}){
 const banned=new Set(excluded.map(x=>x.toLowerCase()));
 return collectorLeaderboard(editions.filter(e=>e.chain?.paidMintVerified===true)).filter(row=>row.rank!==null&&!banned.has(row.address)).slice(0,5).map((row,i)=>({...row,payoutRank:i+1}));
}
