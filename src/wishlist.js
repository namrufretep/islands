// A private, device-local wishlist; not a public demand index or proof of ownership.
const STORAGE_KEY='islands-wishlist-v1';
const MAX=1000;
const textOk=s=>typeof s==='string'&&s.length>0&&s.length<=300;
export function wishKey(record,canonicalId){
 if(/^\d{6}$/.test(canonicalId||'')&&!record?.[5])return 'island:'+canonicalId;
 if(/^geonames:\d+$/.test(record?.[5]||''))return record[5];
 return null;
}
function validEntry(e){
 return e&&typeof e==='object'&&typeof e.key==='string'&&/^(island:\d{6}|geonames:\d+)$/.test(e.key)&&Array.isArray(e.record)&&e.record.length>=5&&textOk(e.record[0])&&textOk(e.record[1])&&textOk(e.record[2])&&Number.isFinite(e.record[3])&&Math.abs(e.record[3])<=90&&Number.isFinite(e.record[4])&&Math.abs(e.record[4])<=180&&(e.key.startsWith('island:')?!e.record[5]:e.record[5]===e.key);
}
export function createWishlist(storage){
 let entries=new Map(),persistent=!!storage;
 try{const parsed=JSON.parse(storage?.getItem(STORAGE_KEY)||'[]');if(Array.isArray(parsed))for(const e of parsed.slice(0,MAX))if(validEntry(e))entries.set(e.key,e);}
 catch{persistent=false;}
 const save=()=>{try{if(!storage)throw Error('Storage unavailable');storage.setItem(STORAGE_KEY,JSON.stringify([...entries.values()]));persistent=true;}catch{persistent=false;}};
 return {list:()=>[...entries.values()].map(e=>({...e,record:[...e.record]})),has:key=>entries.has(key),get persistent(){return persistent;},toggle(record,canonicalId){
  const key=wishKey(record,canonicalId);if(!key)return false;
  if(entries.has(key)){entries.delete(key);save();return false;}
  const entry={key,record:record.slice(0,6)};if(!validEntry(entry)||entries.size>=MAX)return false;
  entries.set(key,entry);save();return true;
 },remove(key){entries.delete(key);save();}};
}
