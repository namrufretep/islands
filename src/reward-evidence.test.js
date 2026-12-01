import test from 'node:test';
import assert from 'node:assert/strict';
import {rankTransfers,rewardClients} from '../server/reward-evidence.js';
const address=n=>'0x'+n.toString(16).padStart(40,'0');
const zero=address(0),a=address(1),b=address(2),c=address(3);
const event=(index,id,from,to)=>({block:'100',index,id:String(id),from,to});
test('reconstructs current ownership, counts orientations once, excludes creator and breaks ties deterministically',()=>{
 const logs=[event(0,1,zero,a),event(1,2,zero,a),event(2,3,zero,b),event(3,5,zero,c),event(4,5,c,b),event(5,7,zero,c)];
 const r=rankTransfers(logs,[b]);assert.deepEqual(r.ranked,[a,c]);
 assert.deepEqual(r.balances.map(x=>[x.address,x.islands,x.editions]),[[b,2,2],[a,1,2],[c,1,1]]);
});
test('rejects missing history, duplicate events, double mint and reverse order',()=>{
 const mint=event(0,1,zero,a),move=event(1,1,a,b);
 for(const logs of [[move],[mint,mint],[mint,event(1,1,zero,b)],[move,mint]])assert.throws(()=>rankTransfers(logs));
});
test('requires distinct HTTPS providers',()=>{
 assert.throws(()=>rewardClients('https://same.example/a','https://same.example/b'));
 assert.throws(()=>rewardClients('http://one.example','https://two.example'));
});
