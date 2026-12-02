import test from 'node:test';
import assert from 'node:assert/strict';
import {rankIslandMatches,paletteFromPixels} from './island-match.js';
const editions=[{id:'000001-N',name:'A',mood:'Ocean blue',chain:{verified:true,minted:false,available:true}},{id:'000002-N',name:'B',mood:'Forest jade',chain:{verified:true,minted:false,available:true}},{id:'000003-N',name:'C',mood:'Ocean blue',chain:{verified:true,minted:true,available:true}},{id:'000004-N',name:'D',mood:'Ocean blue'},{id:'000005-N',name:'E',mood:'Ocean blue',chain:{verified:true,minted:false,available:true,reserved:true}}];
test('matches explicit themes and excludes sold, reserved and unverified live slots',()=>{assert.deepEqual(rankIslandMatches({bio:'I love sailing and ocean'},editions).map(e=>e.id),['000001-N']);assert.equal(rankIslandMatches({activity:'forest garden'},editions)[0].id,'000002-N');});
test('preview never includes minted or reserved slots and empty inputs never invent a match',()=>{assert.equal(rankIslandMatches({},editions,{preview:true}).length,0);assert.deepEqual(new Set(rankIslandMatches({palette:['blue']},editions,{preview:true}).map(e=>e.id)),new Set(['000001-N','000004-N']));});
test('pixel palette uses only color channels and ignores transparent pixels',()=>{assert.deepEqual(paletteFromPixels(Uint8Array.from([0,0,255,255,0,0,255,255,255,0,0,0,0,255,0,255])),['blue','green']);});
