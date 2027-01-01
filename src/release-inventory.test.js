import test from 'node:test';
import assert from 'node:assert/strict';
import {zeroHash,zeroAddress,keccak256,stringToHex} from 'viem';
import {planRelease,variants} from './release-inventory.js';
import {rehearsal} from './release-inventory-view.js';
const hash=s=>keccak256(stringToHex(s));
const items=Array.from({length:17},(_,i)=>({id:530+i,geoId:BigInt(i+1),region:'Europe',north:hash('north'),south:hash('south')}));
function fixture(){
 const mapping={},tokens={};
 for(const item of items){
  mapping[item.geoId]=0n;
  for(const v of variants(item))tokens[v.token]={metadata:zeroHash,image:zeroHash,region:zeroHash,eligible:false,listed:false,locked:false,lot:[0n,0n,0n,false,zeroAddress,0n]};
 }
 return {paid:false,random:false,pending:0n,escrow:'0x'+'11'.repeat(20),mapping,tokens,now:10n};
}
test('batch size capped at sixteen, open auction with no bids never batched',()=>{
 const state=fixture();
 assert.equal(planRelease(items,state).next.args[0].length,16);
 state.mapping[1]=530n;
 for(const v of variants(items[0]))state.tokens[v.token].lot[0]=1n;
 assert.equal(planRelease(items,state).next.functionName,'registerEdition');
});
test('independent sides in every combination',()=>{
 for(const north of [true,false])for(const south of [true,false]){
  const {steps,rows}=rehearsal(north,south);
  for(const [i,reserved] of [north,south].entries()){
   const side=i?'South-Up':'North-Up';
   assert.equal(steps.includes(side+' · issue'),reserved);
   assert.equal(steps.includes(side+' · setMintOffer'),!reserved);
   assert.equal(rows[i].end,reserved?3601n:0n);
  }
 }
});
test('reject unsafe snapshots, mismatched mapping and duplicated islands',()=>{
 const s=fixture();
 for(const bad of [{paid:true},{random:true},{pending:1n},{mapping:{1:531n}}])assert.throws(()=>planRelease(items,{...s,...bad}));
 assert.throws(()=>planRelease([...items,items[0]],s));
 s.tokens[1059].locked=true;
 assert.throws(()=>planRelease(items,s));
});
test('a late first bid routes to auction after registration, public exposure fails closed',()=>{
 const s=fixture(),item=items[0];
 s.mapping[1]=530n;
 for(const v of variants(item))Object.assign(s.tokens[v.token],{metadata:hash(v.uri),image:v.image,lot:[1n,100n,0n,false,'0x'+'33'.repeat(20),210000n]});
 assert.equal(planRelease([item],s).next.functionName,'issue');
 s.tokens[1060].listed=true;
 assert.throws(()=>planRelease([item],s));
 s.tokens[1060].listed=false;
 s.now=100n;
 assert.throws(()=>planRelease([item],s));
});
