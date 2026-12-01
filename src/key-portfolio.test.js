import test from 'node:test';
import assert from 'node:assert/strict';
import {keyCount,unlockLabel,renderKeyHoldings,createKeyPortfolio,portfolioSummary} from './key-portfolio.js';
function fixture(){
 const doc={createElement:tag=>({tag,ownerDocument:doc,children:[],textContent:'',append(...items){this.children.push(...items)},replaceChildren(...items){this.children=items;this.textContent='';}})};
 const out=doc.createElement('div');return {out,text:()=>flatten(out)};
}
function flatten(node){return [node.textContent,...node.children.map(flatten)].join(' ');}
const holding=(id,name='Creator')=>({id,name,username:'creator',liquidKeys:'2',stakedKeys:'1',unlockedKeys:'1',nextUnlockAt:null});
test('counts stay exact; absent balances are not invented as zero',()=>{
 assert.equal(keyCount('900719925474099312345'),'900,719,925,474,099,312,345');
 assert.equal(keyCount('0'),'0');for(const v of [null,undefined,'abc','-1','1.5'])assert.equal(keyCount(v),'Unavailable');
 assert.equal(unlockLabel(null),'No scheduled unlock');assert.equal(unlockLabel('bad'),'Unavailable');
});
test('holdings show readable names and balances without raw prices or code',()=>{
 const f=fixture();renderKeyHoldings({items:[{...holding('one','<script>example</script>'),indicativeBuyPriceAtoms:'99999999999999999999'}]},f.out);
 const text=f.text();assert.ok(text.includes('<script>example</script>')); // Treated as textContent, never HTML.
 for(const label of ['Available','Staked','Unlocked stake','Next unlock'])assert.ok(text.includes(label));
 assert.ok(!text.includes('indicativeBuyPriceAtoms'));assert.ok(!text.includes('99999999999999999999'));
 assert.equal(f.out.children.find(x=>x.tag==='dl').children[5].textContent,'1');
});
test('automatically loads every page and deduplicates overlapping creators',async()=>{
 const f=fixture(),calls=[];
 const view=createKeyPortfolio(f.out,{fetchPage:async(wallet,cursor)=>{calls.push(cursor);return cursor?{items:[holding('one'),holding('two','Second')],nextCursor:null}:{items:[holding('one')],nextCursor:'next'};}});
 await view.load('0x'+'1'.repeat(40));
 assert.deepEqual(calls,[null,'next']);assert.equal(f.out.children.find(x=>x.className==='key-holdings').children.length,2);
 assert.equal(f.out.children.some(x=>x.tag==='button'),false);assert.ok(f.text().includes('Second'));
});
test('changing wallet ignores an earlier pending portfolio response',async()=>{
 const f=fixture();let complete;
 const view=createKeyPortfolio(f.out,{fetchPage:wallet=>wallet.endsWith('1')?new Promise(resolve=>complete=resolve):Promise.resolve({items:[holding('new','New wallet')],nextCursor:null})});
 const old=view.load('0x'+'1'.repeat(40));await view.load('0x'+'2'.repeat(40));complete({items:[holding('old','Wrong wallet')],nextCursor:null});await old;
 assert.ok(f.text().includes('New wallet'));assert.ok(!f.text().includes('Wrong wallet'));
});
test('errors and empty portfolios have a useful message',async()=>{
 const f=fixture();renderKeyHoldings({items:[]},f.out);assert.match(f.text(),/No Creator or Club Keys/);
 const view=createKeyPortfolio(f.out,{fetchPage:async()=>{throw Error('Network')}});await view.load('0x'+'1'.repeat(40));assert.match(f.out.textContent,/Could not load your keys/);
});

test('54 fully staked keys across pages, not 44; unlocked stake is not counted twice',async()=>{
 const f=fixture(),summaries=[];
 const first={id:'a',username:'namrufretep',type:'creator',liquidKeys:'0',stakedKeys:'44',unlockedKeys:'8'};
 const second={id:'b',username:'another',type:'creator',liquidKeys:'0',stakedKeys:'10',unlockedKeys:'10'};
 const view=createKeyPortfolio(f.out,{onPortfolio:p=>{if(p)summaries.push(p)},fetchPage:async(w,c)=>c?{items:[first,second],nextCursor:null}:{items:[first],nextCursor:'two'}});
 await view.load('0x'+'1'.repeat(40));
 assert.equal(summaries[0].complete,false);assert.equal(summaries[0].creatorDiscount,null);
 const p=summaries.at(-1);assert.equal(p.complete,true);assert.equal(p.total,54n);assert.equal(p.staked,54n);assert.equal(p.liquid,0n);
 assert.equal(p.allStakeDiscount,25);assert.equal(p.creatorStake,54n);assert.equal(p.creatorDiscount,25);
 assert.match(f.text(),/Total keys 54/);
});
test('54 staked creator keys qualify for maximum indicative tier',()=>{
 const p=portfolioSummary([{username:'@Namrufretep',type:'creator',liquidKeys:'0',stakedKeys:'54',unlockedKeys:'54'}]);
 assert.equal(p.total,54n);assert.equal(p.creatorStake,54n);assert.equal(p.creatorDiscount,25);
});
test('failed later page does not produce a discount from partial balances',async()=>{
 const f=fixture(),summaries=[];
 const view=createKeyPortfolio(f.out,{onPortfolio:p=>{if(p)summaries.push(p)},fetchPage:async(w,c)=>{if(c)throw Error('Network');return {items:[holding('one')],nextCursor:'two'};}});
 await view.load('0x'+'1'.repeat(40));
 assert.equal(summaries.at(-1).complete,false);assert.equal(summaries.at(-1).creatorDiscount,null);assert.match(f.text(),/Totals are incomplete/);
});

test('all creator stakes qualify; liquid balances and club stakes do not',()=>{const p=portfolioSummary([{tokenId:'163',type:'creator',liquidKeys:'100',stakedKeys:'5'},{tokenId:'164',type:'creator',liquidKeys:'0',stakedKeys:'10'},{tokenId:'165',type:'creator',liquidKeys:'5',stakedKeys:'15'},{tokenId:'900',type:'club',liquidKeys:'0',stakedKeys:'90'},{tokenId:'163',type:'creator',liquidKeys:'100',stakedKeys:'5'}]);assert.equal(p.creatorStake,30n);assert.equal(p.creatorDiscount,20);});

test('all staked Creator and Club Keys qualify equally, liquid keys and duplicate markets do not',()=>{const p=portfolioSummary([{tokenId:'163',type:'creator',liquidKeys:'500',stakedKeys:'20',unlockedKeys:'10'},{tokenId:'900',type:'club',liquidKeys:'0',stakedKeys:'22',unlockedKeys:'22'},{tokenId:'901',type:'channel',liquidKeys:'0',stakedKeys:'8',unlockedKeys:'1'},{tokenId:'900',type:'club',liquidKeys:'0',stakedKeys:'22',unlockedKeys:'22'}]);assert.equal(p.eligibleStake,50n);assert.equal(p.eligibleDiscount,25);assert.equal(p.liquid,500n);assert.equal(portfolioSummary([{tokenId:'900',type:'club',stakedKeys:'50'}],{complete:false}).eligibleDiscount,null);});
