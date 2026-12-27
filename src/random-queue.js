// The contract accepts up to 16 concurrent draws, then stops admissions once
// the current batch window closes. No wall-clock time or local cache is used.
export function isRandomQueueBlocked(pending,admission,now){
 return pending>0n&&(pending>=16n||now>=admission);
}
export function randomMintBlockReason({active,count,pending,totalPending,admissionClosesAt,now}){
 if(active!==true)return 'Random mint unavailable: currently closed.';
 if(pending!==0n)return 'Random mint unavailable: you have an earlier request. Check Your discovery progress; do not pay again.';
 if(isRandomQueueBlocked(totalPending,admissionClosesAt,now))return 'Random mint temporarily unavailable: the shared draw queue is awaiting settlement. No new payment requested. Please retry after the queue is cleared.';
 if(count<=totalPending)return 'Random mint unavailable: no edition currently requestable in this pool.';
 return null;
}
const uint=n=>typeof n==='bigint'&&n>=0n;
const address=a=>typeof a==='string'&&/^0x[0-9a-f]{40}$/i.test(a)&&!/^0x0{40}$/i.test(a);
const region=r=>typeof r==='string'&&/^0x[0-9a-f]{64}$/i.test(r);
export async function readRandomQueueSnapshot(read,now){
 const [pending,admission,head]=await Promise.all([read('pendingDraws'),read('admissionClosesAt'),read('nextDraw')]);
 if(!uint(now)||!uint(pending)||!uint(admission)||!uint(head)||head===0n||pending>16n||(pending===0n)!==(admission===0n))throw Error('Random queue state could not be verified');
 const blocked=isRandomQueueBlocked(pending,admission,now);
 if(pending===0n)return {pending,admission,head,now,blocked,draw:null,oracleStatus:null};
 const draw=await read('getDraw',[head]);
 if(draw?.id!==head||!uint(draw.sequence)||!uint(draw.expiresAt)||!uint(draw.price)||draw.price===0n||!uint(draw.word)||typeof draw.ready!=='boolean'||!address(draw.payer)||!address(draw.recipient)||!address(draw.paymentToken)||!region(draw.region))throw Error('Random queue head could not be verified');
 let oracleStatus=null;
 if(!draw.ready)try{const status=await read('entropyRequestStatus',[head]);if(Number.isInteger(status)&&status>=0&&status<=255)oracleStatus=status;}catch{}
 return {pending,admission,head,now,blocked,draw,oracleStatus};
}
// Admin recovery advances only a blocked and already-randomized FIFO head.
// It never selects a new random number, cancels, claims or redirects a draw.
export function canAllocateBlockedQueue(s){
 return !!s&&s.blocked===true&&uint(s.now)&&uint(s.pending)&&uint(s.admission)&&uint(s.head)&&s.head>0n&&s.pending<=16n&&isRandomQueueBlocked(s.pending,s.admission,s.now)&&s.draw?.id===s.head&&s.draw.ready===true;
}
export function sameAllocationReview(before,after){
 if(!canAllocateBlockedQueue(before)||!canAllocateBlockedQueue(after)||before.head!==after.head||before.admission!==after.admission)return false;
 const a=before.draw,b=after.draw;
 return ['id','sequence','expiresAt','price','word','ready'].every(k=>a[k]===b[k])&&['payer','recipient','paymentToken','region'].every(k=>a[k]?.toLowerCase()===b[k]?.toLowerCase());
}
