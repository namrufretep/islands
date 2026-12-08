import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('each verified owned edition has the same Farcaster and X share links as the Index',()=>{
 const source=readFileSync(new URL('./main.js',import.meta.url),'utf8');
 const render=source.slice(source.indexOf('function renderMyIslands(){'),source.indexOf("$('myIslandsRefresh').onclick"));
 const compactStatus=source.slice(source.indexOf('function compactMintStatus('),source.indexOf('function editionRecord('));
 const nodes=()=>({dataset:{},classList:{add(){}},children:[],append(...items){this.children.push(...items);},replaceChildren(){this.children=[];},setAttribute(){},textContent:''});
 const grid=nodes(),status=nodes(),edition={id:'000001-N',name:'Bouvetøya',orientation:'North-Up',chain:{verified:true,minted:true}};
 const doc={createElement:nodes};
 const mount=new Function('document','$','connectedAddress','flexibleAvailability','publishedEditions','ownedEditions','editionRecord','editionStatus','collectionReleased','acquisitionButtons','farcasterShareLink','shareLink',compactStatus+render+';renderMyIslands();');
 mount(doc,id=>id==='myIslandsGrid'?grid:status,'0x123',true,[edition],()=>[edition],nodes,()=>({mint:'Minted'}),true,nodes,e=>({network:'farcaster',id:e.id}),e=>({network:'x',id:e.id}));
 assert.equal(grid.children.length,1);
 const mint=grid.children[0].children.filter(n=>n.className==='compact-mint-status');
 assert.equal(mint.length,1);assert.equal(mint[0].textContent,'✓ MINTED');assert.equal(mint[0].dataset.minted,'true');
 const sharing=grid.children[0].children.find(n=>n.className==='artwork-actions');
 assert.deepEqual(sharing.children,[{network:'farcaster',id:'000001-N'},{network:'x',id:'000001-N'}]);
});
