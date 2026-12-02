import {expectedIslands,expectedEditions,additions,addedAliases} from './review-inventory-test-helper.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {canonicalTokenId,directPriceForStake,modePriceForStake,stakingQuoteTypedData} from './launch-config.js';
import {hashTypedData} from 'viem';

test('canonical allocation gives two unique independent slots and permits future expansion',()=>{
 const ids=new Set();for(let island=1;island<=500;island++)for(const orientation of ['N','S'])ids.add(canonicalTokenId(String(island).padStart(6,'0')+'-'+orientation));
 assert.equal(ids.size,1000);assert.equal(canonicalTokenId('000001-N'),1);assert.equal(canonicalTokenId('000001-S'),2);
 for(const bad of ['000000-N','000001-X','1-N','000001-N-extra'])assert.throws(()=>canonicalTokenId(bad));
});
test('staking tiers use the direct price, including exact threshold boundaries',()=>{
 for(const [keys,price] of [[0,750000],[1,712500],[4,712500],[5,675000],[14,675000],[15,637500],[29,637500],[30,600000],[49,600000],[50,562500]])assert.equal(directPriceForStake(keys),BigInt(price)*10n**18n);
 assert.throws(()=>directPriceForStake(-1));
});
test('all mint modes apply the same staking tiers',()=>{
 for(const [keys,blind,regional,direct] of [[0,250000,500000,750000],[1,237500,475000,712500],[4,237500,475000,712500],[5,225000,450000,675000],[14,225000,450000,675000],[15,212500,425000,637500],[29,212500,425000,637500],[30,200000,400000,600000],[49,200000,400000,600000],[50,187500,375000,562500]]){
  for(const [mode,price] of Object.entries({blind,regional,direct}))assert.equal(modePriceForStake(mode,keys),BigInt(price)*10n**18n);
 }
 assert.throws(()=>modePriceForStake('unknown',0));assert.throws(()=>modePriceForStake('blind',-1));
});
test('released-plan candidate hashes match every actual metadata file and artwork',()=>{
 const plan=JSON.parse(readFileSync(new URL('../public/launch/release-plan.json',import.meta.url)));
 assert.equal(plan.status,'preparation_only');assert.equal(plan.collection_address,null);assert.equal(plan.secondary_royalty_bps,1000);assert.equal(plan.secondary_royalty_recipient,'0x69d77152842eff2642af99cde5b8513e7c77b1b3');assert.equal(plan.primary_proceeds_recipient,'0xfc5708cb64604dcf6f62de5d63a051ed577e10c1');assert.equal(plan.target_islands,500);assert.equal(plan.prepared_islands,expectedIslands);assert.equal(plan.prepared_editions,expectedEditions);
 assert.equal(plan.editions.length,expectedEditions);assert.equal(new Set(plan.editions.map(e=>e.token_id)).size,expectedEditions);
 for(const e of plan.editions){
  assert.equal(e.release_status,'not_released');assert.equal(e.token_id,canonicalTokenId(e.artwork_id));
  const metadata=readFileSync(new URL('../public'+new URL(e.metadata_uri).pathname,import.meta.url));
  assert.equal(createHash('sha256').update(metadata).digest('hex'),e.metadata_sha256);
  const image=readFileSync(new URL('../public'+new URL(e.image_url).pathname,import.meta.url));
  assert.equal(createHash('sha256').update(image).digest('hex'),e.image_sha256);
 }
});
test('signed eligibility is bound to contract, chain and recipient',()=>{
 const message={payer:'0x00000000000000000000000000000000000a11ce',recipient:'0x0000000000000000000000000000000000000b0b',tokenId:1n,basePrice:750000n*10n**18n,stakedKeys:50n,stakeBlock:999n,issuedAt:1000n,deadline:1300n,nonce:0n,verifierVersion:1n,metadataHash:'0x'+'12'.repeat(32)};
 const original=stakingQuoteTypedData('0x0000000000000000000000000000000000001234',message);
 const hash=hashTypedData(original);
 assert.notEqual(hash,hashTypedData({...original,message:{...message,recipient:message.payer}}));
 assert.notEqual(hash,hashTypedData({...original,domain:{...original.domain,chainId:84532}}));
 assert.notEqual(hash,hashTypedData(stakingQuoteTypedData('0x0000000000000000000000000000000000005678',message)));
});

 test('reward release review shows the agreed split and no false inventory blocker',()=>{
 const plan=JSON.parse(readFileSync(new URL('../public/launch/release-plan.json',import.meta.url)));
 assert.equal(plan.primary_proceeds_percent,85);assert.equal(plan.reward_pool_percent,15);
 assert.equal(plan.reward_round_paid_editions,100);assert.deepEqual(plan.reward_rank_shares_percent,[60,25,10,3,2]);
 assert.equal(plan.reward_pool_address,null);assert.equal(plan.reward_policy_status,'candidate_not_activated');
 assert.equal(plan.blockers.includes('500-island preparation target not reached'),plan.prepared_islands<plan.target_islands);
 });
