import test from 'node:test';
import assert from 'node:assert/strict';
import {atlasThemes,readAtlasTheme,saveAtlasTheme,validAtlasTheme} from './atlas-theme.js';
test('exactly five unique themes, original red default',()=>{
 assert.equal(atlasThemes.length,5);
 assert.equal(new Set(atlasThemes.map(t=>t.color)).size,5);
 assert.equal(validAtlasTheme('unknown'),'signal-red');
 assert.equal(readAtlasTheme(null),'signal-red');
});
test('selection survives reopening and storage failures are safe',()=>{
 const map=new Map();const storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 assert.equal(saveAtlasTheme(storage,'ocean-blue'),'ocean-blue');
 assert.equal(readAtlasTheme(storage),'ocean-blue');
 assert.equal(saveAtlasTheme({setItem(){throw Error()}},'sage-green'),'sage-green');
 assert.equal(readAtlasTheme({getItem(){throw Error()}}),'signal-red');
});
