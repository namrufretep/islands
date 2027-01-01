import test from 'node:test';
import assert from 'node:assert/strict';
import {minimum,price,phase,countdown,amount} from './reservation-state.js';
test('exact USDC amounts, no rounded bids',()=>{
 assert.equal(price(minimum({price:0n})),'0.21');
 const min=minimum({price:210000n});
 assert.equal(amount('0,26',min),260000n);
 for(const v of ['0.25','0.259','-1','1e9'])assert.throws(()=>amount(v,min));
});
test('independent times, no extension at the boundary, regular mint for unbid siblings',()=>{
 const lot={price:210000n,deliverBy:200,endsAt:3700};
 assert.equal(phase(lot,3699),'Final hour');assert.equal(phase(lot,3700),'Ended');
 assert.equal(countdown(7299,3699),'01:00:00');
 assert.equal(phase({price:0n,registered:true,deliverBy:400},300),'Regular mint');
});
