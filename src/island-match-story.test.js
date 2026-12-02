import test from 'node:test';
import assert from 'node:assert/strict';
import {islandStory,matchShareText} from './island-match-story.js';
import {rankIslandMatches} from './island-match.js';
test('caption is deterministic, grounded in winning contributions and no invented unsupported theme',()=>{
 const e={id:'000001-N',name:'Example Island',orientation:'North-Up',contributions:[{key:'palette',weight:5},{key:'freshwater',weight:8}]};
 const result=islandStory(e);
 assert.equal(result.theme,'freshwater');assert.deepEqual(result,islandStory(e));assert.match(result.poem,/^Example Island — /);
 assert.equal(islandStory({...e,contributions:[{key:'uninhabited',weight:99}]}),null);
 assert.equal(islandStory({...e,contributions:[{key:'polar',weight:0}]}),null);
});
test('actual match chooses a supported story and share contains no profile text or FID',()=>{
 const data={bio:'private input art music',activity:'creative',palette:['purple'],seed:'123456789'};
 const e={id:'000001-N',name:'Example',orientation:'North-Up',mood:'Amethyst',chain:{verified:true,minted:false,available:true}};
 const match=rankIslandMatches(data,[e])[0];assert.ok(match.story);assert.equal(match.story.theme,'Art & design');
 const shared=matchShareText(match);assert.match(shared,/Example/);assert.ok(shared.includes(match.story.title));
 assert.ok(!shared.includes(data.seed)&&!shared.includes(data.bio)&&!shared.includes(data.activity));
 assert.deepEqual(rankIslandMatches(data,[{...e,chain:{verified:true,minted:true,available:false}}]),[]);
});
test('color-only matching yields a color caption, not a personality judgment',()=>{
 const e={id:'000001-N',name:'Example',orientation:'North-Up',mood:'Ocean blue'};
 assert.equal(rankIslandMatches({palette:['blue']},[e],{preview:true})[0].story.theme,'palette');
});
