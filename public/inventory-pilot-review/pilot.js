export const COLLECTION='0x2121444f90756f6de90098d361294083522435a9';
export const DIGEST='9f7fcebeccd536463471b65aba2d6dbf242611d59de91b50d60725360d11c1cd';
const region='7b127d6d3d8955d0bfc30e8388b79db78a88bc9be67bb8179df7bf081a756137';
const images=['edb32f4e7d04d797a26864ee10c5a7715ac883d2a39d45ca5e2350fbe17b8869','ce09a0ca71534d5ebd1ee727bafce67770c543e99486c2dce269b5e22b667853'];
const word=n=>BigInt(n).toString(16).padStart(64,'0');
export function exactPilotCalls(){
 const calls=[];
 for(let i=0;i<2;i++){
  const uri='https://islands-kappa.vercel.app/nft/000001-'+(i?'S':'N')+'.json';
  const u=new TextEncoder().encode(uri),hex=Array.from(u,b=>b.toString(16).padStart(2,'0')).join('');
  const tail=word(u.length)+hex.padEnd(Math.ceil(u.length/32)*64,'0'),t=word(i+1);
  const data=['c46bc2b2'+word(1)+word(i)+word(128)+images[i]+tail,'f5297bee'+t+region,'184f5cb0'+t+word(1),'db4c0bf3'+t+word(96)+word(750000n*10n**18n)+tail];
  for(const d of data)calls.push(Object.freeze({to:COLLECTION,value:'0x0',data:'0x'+d}));
 }
 return Object.freeze(calls);
}
export async function verifyPilotCalls(calls,sha){
 if(calls.length!==8||await sha(new TextEncoder().encode(JSON.stringify(calls)))!==DIGEST)throw Error('Exact reviewed call digest mismatch');
 return true;
}
