import test from 'node:test';
import assert from 'node:assert/strict';
import {renderLeaderboards} from './leaderboard-view.js';
import {createWalletNames} from './wallet-names.js';
import {CREATOR_ADDRESS} from './launch-config.js';
import {readFileSync} from 'node:fs';

function node(tag){return {tag,children:[],textContent:'',classList:{add(){}},append(...children){this.children.push(...children);},replaceChildren(){this.children=[];}};}
const a='0x'+'ab'.repeat(20), b='0x'+'cd'.repeat(20), creator=CREATOR_ADDRESS.toLowerCase();
const data={mintedEditions:5,mintedIslands:5,recordedCheersUnits:'0',recordedTrades:0,byAmount:[],byTrades:[],collectors:[{address:a,rank:1,editions:3,islands:3},{address:b,rank:2,editions:1,islands:1},{address:creator,rank:null,isCreator:true,editions:1,islands:1}]};
function setup(){const out=node('div');out.ownerDocument={createElement:node};return out;}
function rows(out){return out.children.find(n=>n.className==='leaderboard-scroll').children[0].children.find(n=>n.tag==='tbody').children;}
test('collector identities use verified name resolver and preserve ranking, fallback and creator label',async()=>{
 const out=setup(),names=createWalletNames(async url=>({ok:true,json:async()=>({address:url.endsWith(a)?a:b,username:url.endsWith(a)?'alice':null})})),pending=[];
 renderLeaderboards(data,out,{walletIdentity(address,fallback){const n=node('span');n.textContent=fallback;n.title=address;const update=name=>{if(name)n.textContent='@'+name;};update(names.get(address));pending.push(names.resolve(address).then(update));return n;}});
 await Promise.all(pending);const r=rows(out);
 assert.deepEqual(r.map(row=>row.children[0].textContent),['1','2','—']);
 assert.deepEqual(r.map(row=>row.children[1].children[0].textContent),['@alice',b.slice(0,6)+'…'+b.slice(-4),'@namrufretep']);
 assert.equal(r[0].children[1].children[0].title,a);
 assert.equal(r[2].children[1].children[1].textContent,' · Creator (unranked)');
 assert.deepEqual(r.map(row=>row.children[2].textContent),['3','1','1']);
});
test('default fallback works and main passes existing walletIdentity to leaderboard',()=>{
 const out=setup();renderLeaderboards(data,out);assert.equal(rows(out)[0].children[1].children[0].textContent,a.slice(0,6)+'…'+a.slice(-4));
 assert.match(readFileSync(new URL('./main.js',import.meta.url),'utf8'),/function updateLeaderboards\(\)\{renderLeaderboards\([^\n]*,walletIdentity\}\);\}/);
});
