import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeFunctionData,encodeAbiParameters,encodeEventTopics,parseAbi,zeroAddress} from 'viem';
import {planAtomicCheckout,verifyAtomicCheckoutReceipt} from './atomic-checkout.js';
import {flexibleTokenAbi} from './flexible-browser-checkout.js';
import {flexibleAbi} from './flexible-checkout.js';
const account='0x'+'11'.repeat(20),collection='0x'+'22'.repeat(20),token='0x'+'33'.repeat(20),other='0x'+'44'.repeat(20),region='0x'+'00'.repeat(32);
const s={account,collection,asset:{address:token},selection:{mode:'direct',tokenId:7n},metadataHash:'0x'+'ab'.repeat(32),basePrice:1000000n,balance:2000000n,allowance:0n,fee:0n};
test('exact approval then full price direct mint, never reset or unlimited approval',()=>{
 const p=planAtomicCheckout(s);
 assert.equal(p.calls.length,2);
 assert.deepEqual(decodeFunctionData({abi:flexibleTokenAbi,data:p.calls[0].data}).args,[collection,1000000n]);
 assert.equal(p.calls[0].to,token);
 assert.equal(p.calls[1].to,collection);
 assert.equal(p.calls[1].value,'0x0');
 assert.equal(decodeFunctionData({abi:flexibleAbi,data:p.calls[1].data}).functionName,'mintWithToken');
 for(const allowance of [1n,1000000n,2000000n])assert.throws(()=>planAtomicCheckout({...s,allowance}),/zero/);
 assert.throws(()=>planAtomicCheckout({...s,balance:1n}),/Insufficient/);
});
test('random batch includes exact original region and entropy fee',()=>{
 for(const [mode,r,price] of [['blind',region,350000n],['regional','0x'+'ab'.repeat(32),600000n]]){
  const p=planAtomicCheckout({...s,selection:{mode,region:r},basePrice:price,fee:5n});
  assert.equal(p.calls[1].value,'0x5');
  assert.deepEqual(decodeFunctionData({abi:flexibleAbi,data:p.calls[1].data}).args,[token,r,account,price]);
 }
});
const abi=parseAbi(['event Approval(address indexed owner,address indexed spender,uint256 value)','event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)','event PaidMint(uint256 indexed tokenId,address indexed payer,address indexed recipient,address paymentToken,uint256 price,address payout)','event RandomMintRequested(uint256 indexed drawId,uint64 indexed sequence,address indexed payer,address paymentToken,bytes32 region,uint256 price)']);
const ev=(address,eventName,args,data='0x')=>({address,topics:encodeEventTopics({abi,eventName,args}),data});
const approval=price=>ev(token,'Approval',{owner:account,spender:collection},encodeAbiParameters([{type:'uint256'}],[price]));
const paid=ev(collection,'PaidMint',{tokenId:7n,payer:account,recipient:account},encodeAbiParameters([{type:'address'},{type:'uint256'},{type:'address'}],[token,1000000n,other]));
const transfer=ev(collection,'Transfer',{from:zeroAddress,to:account,tokenId:7n});
test('direct success requires exact approval, paid event and transfer to payer',()=>{
 const r=planAtomicCheckout(s),receipt={status:'success',logs:[approval(1000000n),paid,transfer]};
 assert.deepEqual(verifyAtomicCheckoutReceipt(receipt,r),{kind:'mint',tokenId:7n});
 for(const logs of [[paid,transfer],[approval(2000000n),paid,transfer],[approval(1000000n),paid]])assert.throws(()=>verifyAtomicCheckoutReceipt({...receipt,logs},r));
 assert.throws(()=>verifyAtomicCheckoutReceipt(receipt,{...r,tokenId:'8'}));
 assert.throws(()=>verifyAtomicCheckoutReceipt({...receipt,status:'reverted'},r));
});
test('random success binds actual request to payer, price, asset and region',()=>{
 const r=planAtomicCheckout({...s,selection:{mode:'blind',region},basePrice:350000n,fee:5n});
 const requested=ev(collection,'RandomMintRequested',{drawId:2n,sequence:3n,payer:account},encodeAbiParameters([{type:'address'},{type:'bytes32'},{type:'uint256'}],[token,region,350000n]));
 const receipt={status:'success',logs:[approval(350000n),requested]};
 assert.deepEqual(verifyAtomicCheckoutReceipt(receipt,r),{kind:'draw',drawId:2n});
 assert.throws(()=>verifyAtomicCheckoutReceipt(receipt,{...r,region:'0x'+'aa'.repeat(32)}));
});
