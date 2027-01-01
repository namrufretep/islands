export const first=210000n,step=50000n;
export const price=n=>String(n/1000000n)+'.'+String(n/10000n%100n).padStart(2,'0');
export const minimum=lot=>lot.price?lot.price+step:first;
export function amount(value,min){
 if(!/^\d{1,10}([.,]\d{1,2})?$/.test(value))throw Error('Use up to two decimals.');
 const [whole,cents='']=value.split(/[.,]/);
 const n=BigInt(whole)*1000000n+BigInt(cents.padEnd(2,'0'))*10000n;
 if(n<min)throw Error('Minimum '+price(min)+' USDC');
 return n;
}
export function phase(lot,now){
 if(lot.closed)return lot.endsAt?'Delivered':'Expired';
 if(lot.endsAt)return now>=lot.endsAt?'Ended':'Final hour';
 if(!lot.price&&lot.registered)return 'Regular mint';
 if(now>=lot.deliverBy)return 'Expired';
 return lot.price?'Reserved':'Open';
}
export function countdown(end,now){
 const left=Math.max(0,end-now);
 return [Math.floor(left/3600),Math.floor(left/60)%60,left%60].map(n=>String(n).padStart(2,'0')).join(':');
}
