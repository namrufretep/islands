import {writeFileSync} from 'node:fs';import {createHash} from 'node:crypto';import {parseAbi,encodeFunctionData,keccak256,stringToHex} from 'viem';
const islands=[[2,"Sicily","Southern Europe","2f413f4af49268e616a0ed4dee776501925c286577ea317e1edb64efdee7dbc3","103d582e0d69e472252c6a06452df67ed47caae3bb6e8deb28ce96ea861dd8fa"],[3,"Iceland","Northern Europe","441f9ad249182c4777776eb4836075b67441d112196be44d83d06833166241eb","ae7bd6627212b79cf06977395dc2367e0937f6db771798c80fdb2007c2affb67"],[4,"Madagascar","East Africa","4040e3556b1a5eaa2214c8291a06ed1cdf7d63f311925a0d09c22c43a734ad7e","4406bb337da50e9d54634e1f721dc44b106d43c7a6a547c7288f701345fb2c8b"],[5,"Greenland","Arctic","fe8c9e00c393d8d13f207ccc7096bff2b475853f4aba986db947687780f72c04","013a9d6aeffd12ba2731610e2133cde83756f7ed1718a37b034de21baed76802"]];
const collection='0x2121444f90756f6de90098d361294083522435a9';
const abi=parseAbi(['function registerEdition(uint256,bool,string,bytes32)','function setEditionRegion(uint256,bytes32)','function setRandomEligibility(uint256,bool)','function setMintOffer(uint256,string,uint256)']);
const calls=[];for(const [island,name,region,n,s] of islands)for(const [south,image] of [[false,n],[true,s]]){
 const token=BigInt(island*2-(south?0:1)),uri='https://islands-kappa.vercel.app/nft/'+String(island).padStart(6,'0')+'-'+(south?'S':'N')+'.json';
 for(const [functionName,args] of [['registerEdition',[BigInt(island),south,uri,'0x'+image]],['setEditionRegion',[token,keccak256(stringToHex(region))]],['setRandomEligibility',[token,true]],['setMintOffer',[token,uri,750000n*10n**18n]]])calls.push({to:collection,value:'0x0',data:encodeFunctionData({abi,functionName,args})});
}
const digest=createHash('sha256').update(JSON.stringify(calls)).digest('hex');
if(digest!=='56288560148215629f314fa0765b6a82b19038b2f7a385ea17367d5f8b4a9148')throw Error('Next group differs from independent review');
writeFileSync(new URL('../public/inventory-group-review/group.json',import.meta.url),JSON.stringify({calls,digest}));
console.log('Verified exact 32-call registration group.');
