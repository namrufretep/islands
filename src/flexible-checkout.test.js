import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeFunctionData,keccak256} from 'viem';
import {flexibleAbi,flexiblePriceAtoms,encodePriceUpdate,encodeIslandBatch,readFlexiblePayment} from './flexible-checkout.js';
import {KEY_ADDRESS,CREATOR_ADDRESS} from './launch-config.js';
test('exact decimal prices, no rounding or overflow',()=>{
 assert.equal(flexiblePriceAtoms('350000',18),350000n*10n**18n);
 assert.equal(flexiblePriceAtoms('0.0100',6),10000n);
 for(const v of ['0','-1','1e6','0.0000001','999999999999999999999999999999999999999'])assert.throws(()=>flexiblePriceAtoms(v,6));
 const d=decodeFunctionData({abi:flexibleAbi,data:encodePriceUpdate({token:KEY_ADDRESS,enabled:true,discovery:'350000',expedition:'600000',destination:'1000000',decimals:18})});
 assert.equal(d.functionName,'configurePayment');assert.equal(d.args[4],1000000n*10n**18n);
});
test('native inventory ABI and duplicate validation',()=>{
 const r={islandId:1,region:'Subantarctic',northImageSha256:'0x'+'11'.repeat(32),southImageSha256:'0x'+'22'.repeat(32)};
 const d=decodeFunctionData({abi:flexibleAbi,data:encodeIslandBatch([r])});
 assert.equal(d.functionName,'registerIslandBatch');assert.equal(d.args[0][0].islandId,1n);
 assert.throws(()=>encodeIslandBatch([r,r]));assert.throws(()=>encodeIslandBatch([]));
});
test('read live price only with exact runtime and ownership',async()=>{
 const code='0x6000',collection='0x'+'12'.repeat(20);
 const client={getChainId:async()=>8453,getBytecode:async()=>code,readContract:async({functionName,blockNumber})=>{assert.equal(blockNumber,123n);return {owner:CREATOR_ADDRESS,CREATOR:CREATOR_ADDRESS,KEY:KEY_ADDRESS,payments:[true,350n,600n,1000n]}[functionName]}};
 const cfg={collection,codeHash:keccak256(code),token:KEY_ADDRESS,blockNumber:123n};
 assert.equal((await readFlexiblePayment(client,cfg)).prices.direct,1000n);
 await assert.rejects(readFlexiblePayment(client,{...cfg,codeHash:'0x'+'11'.repeat(32)}));
});
