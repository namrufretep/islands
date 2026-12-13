import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {islandActions,mintEntryUrl} from './island-acquisition.js';
import {hasVerifiedMint} from './gallery-inventory.js';
const origin='https://islands-kappa.vercel.app';
test('island actions distinguish reservation, primary acquisition, resale and unknown issuance',()=>{
 assert.deepEqual(islandActions({artwork:'Not existing',mint:'Not minted'}),['reserve']);
 assert.deepEqual(islandActions({artwork:'Exists',mint:'Not minted'}),['buy','luck']);
 assert.deepEqual(islandActions({artwork:'Exists',mint:'Minted'}),['offer']);
 assert.deepEqual(islandActions({artwork:'Exists',mint:'Not verified'}),[]);
});
test('direct mint routes retain exact N/S edition; luck clears the direct selection',()=>{
 for(const id of ['000076-N','000076-S']){
  const url=new URL(mintEntryUrl('direct',id,origin));assert.equal(url.origin,origin);
  assert.equal(url.searchParams.get('mint'),'direct');assert.equal(url.searchParams.get('destination'),id);
 }
 const luck=new URL(mintEntryUrl('blind','000076-N',origin));
 assert.equal(luck.searchParams.get('mint'),'blind');assert.equal(luck.searchParams.has('destination'),false);
 assert.throws(()=>mintEntryUrl('direct','../bad',origin));assert.throws(()=>mintEntryUrl('unknown',null,origin));
});
test('detail and gallery actions route exact editions without requesting payment',()=>{
 const source=readFileSync(new URL('./main.js',import.meta.url),'utf8');
 const helper=source.slice(source.indexOf('function acquisitionButtons('),source.indexOf('function openOffer('));
 const document={createElement:tag=>({tag,dataset:{},children:[],append(...items){this.children.push(...items);}})};
 const calls=[];
 const reservationConfig=source.match(/const reservationStart=(\d+),reservationStep=(\d+);/);assert.ok(reservationConfig);
 const makeRender=(config)=>new Function('document','islandActions','openMint','openOffer','directBuyLabel','reservationStart','reservationStep','flexibleReviewConfig','hasVerifiedMint',helper+';return acquisitionButtons;')(document,islandActions,(...args)=>calls.push(args),edition=>calls.push(['offer',edition.id]),()=> 'Buy · 1,000,000 $KEY',Number(reservationConfig[1]),Number(reservationConfig[2]),config,hasVerifiedMint);
 const render=makeRender(null);
 for(const suffix of ['N','S']){
  const edition={id:'000076-'+suffix};
  const buttons=render({artwork:'Exists',mint:'Not minted'},edition).children;
  assert.deepEqual(buttons.map(b=>b.textContent),['Buy · 1,000,000 $KEY','Try your luck →']);
  buttons[0].onclick();assert.deepEqual(calls.pop(),['direct',edition.id]);
  buttons[1].onclick();assert.deepEqual(calls.pop(),['blind']);
  const offer=render({artwork:'Exists',mint:'Minted'},edition).children[0];
  assert.equal(offer.textContent,'Make an offer');offer.onclick();assert.deepEqual(calls.pop(),['offer',edition.id]);
 }
 const reservation=render({artwork:'Not existing',mint:'Not minted'},null).children.find(item=>item.tag==='button');
 assert.equal(reservation.disabled,true);
 assert.equal(reservation.textContent,'Reserve · 1,000,000 $KEY');
 const future=makeRender({usdcMint:true})({artwork:'Not existing',mint:'Not minted'},null).children;
 assert.equal(future.find(x=>x.tag==='button').textContent,'Reserve · Coming soon');
 assert.ok(future.find(x=>x.tag==='button').disabled);
 assert.ok(future.find(x=>x.tag==='small').textContent.includes('USDC'));
});

test('direct buy label uses live price and reports unavailable pricing honestly',()=>{
 const source=readFileSync(new URL('./main.js',import.meta.url),'utf8');
 const helper=source.slice(source.indexOf('function directBuyLabel('),source.indexOf('function acquisitionButtons('));
 const label=(prices,preview=null,config={})=>new Function('flexibleReviewConfig','flexiblePrices','verifiedMintPreview','referencePrice','keyDisplay','mintPriceText',helper+';return directBuyLabel();')(config,prices,preview,()=>750000n*10n**18n,n=>(n/10n**18n).toLocaleString('en-US')+' $KEY',(n,a)=>String(Number(n)/10**a.decimals)+' '+a.label);
 assert.equal(label({direct:1000000n*10n**18n}),'Buy · 1,000,000 $KEY');
 assert.equal(label({direct:1200000n*10n**18n}),'Buy · 1,200,000 $KEY');
 assert.equal(label(null),'Buy · Check live price');
 assert.equal(label(null,null,null),'Buy · 750,000 $KEY');
 const usdc={usdcMint:true,mintAsset:{decimals:6,label:'USDC'}};
 assert.equal(label({direct:190000n},null,usdc),'Buy · 0.19 USDC');
 assert.equal(label(null,null,usdc),'Buy · Check USDC price');
});
