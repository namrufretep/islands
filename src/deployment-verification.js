import {keccak256,isHex,size} from 'viem';
export function verifyRuntimeTemplate(actual,template,references){
 if(!isHex(actual)||!isHex(template)||size(actual)!==size(template)||!references||typeof references!=='object')throw Error('Runtime size or template invalid');
 const observed=actual.slice(2).toLowerCase().split(''),expected=template.slice(2).toLowerCase().split('');
 const used=new Set();
 for(const group of Object.values(references)){
  if(!Array.isArray(group))throw Error('Invalid immutable references');
  for(const {start,length} of group){
   if(!Number.isSafeInteger(start)||!Number.isSafeInteger(length)||start<0||length<=0||start+length>size(template))throw Error('Invalid immutable range');
   for(let i=start*2;i<(start+length)*2;i++){if(used.has(i))throw Error('Overlapping immutable ranges');used.add(i);observed[i]='0';expected[i]='0';}
  }
 }
 if(observed.join('')!==expected.join(''))throw Error('Runtime code mismatch outside immutable slots');
 return keccak256(actual);
}
