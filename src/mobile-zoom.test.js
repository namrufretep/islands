import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
test('normal screens suppress double tap zoom without disabling accessible browser pinch zoom',()=>{
 const css=read('./style.css'),html=read('../index.html');
 assert.match(css,/#app,\s*dialog:not\(\.artwork-viewer\)\s*\{touch-action:manipulation;\}/);
 const viewport=html.match(/<meta name="viewport" content="([^"]+)"/)?.[1];
 assert.ok(viewport);assert.doesNotMatch(viewport,/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(?:\D|$)/i);
});
test('atlas gesture surface and body-mounted artwork viewer stay intact',()=>{
 assert.match(read('./impossible-atlas.css'),/#worldMap>svg\{[^}]*touch-action:none/);
 assert.match(read('./image-viewer.js'),/document\.body\.append\(dialog\)/);
 assert.match(read('./image-viewer.js'),/dialog\.className='artwork-viewer'/);
});
