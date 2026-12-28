import test from 'node:test';
import assert from 'node:assert/strict';
import {readAwaitingClaims,claimCountLabel} from './awaiting-claims.js';

test('only reserved editions count, even with inactive offers and pending draws',async()=>{
 const client={multicall:async ({contracts,blockNumber,allowFailure})=>{
  assert.equal(blockNumber,99n);assert.equal(allowFailure,false);
  assert.ok(contracts.every(c=>c.functionName==='reservedEdition'&&c.address==='collection'));
  return contracts.map(c=>[384n,631n].includes(c.args[0]));
 }};
 const awaitingClaim=await readAwaitingClaims(client,'collection',99n,[384n,631n,800n]);
 assert.equal(claimCountLabel({awaitingClaim,pending:3n}),'2');
 assert.equal(await readAwaitingClaims(client,'collection',100n,[]),0);
 assert.equal(claimCountLabel({awaitingClaim:0}),'0');
});
test('failed or incomplete checks never display a false zero',async()=>{
 for(const multicall of [async()=>{throw Error('offline')},async()=>[],async()=>[null]]){
  assert.equal(claimCountLabel({awaitingClaim:await readAwaitingClaims({multicall},'collection',99n,[1n])}),'—');
 }
 assert.equal(claimCountLabel(null),'—');
});
