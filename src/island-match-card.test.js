import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import sharp from 'sharp';
import catalog from '../server/island-match-card-catalog.js';
import {publicMatchCard,cardUrls,cardHtml,cardPng,cardSvg} from '../server/island-match-card.js';
import {matchCardUrl,matchXShareUrl} from './island-match-card.js';
test('card catalog exactly matches all prepared editions',()=>{
 const source=readFileSync(new URL('./main.js',import.meta.url),'utf8');
 const editions=JSON.parse(source.match(/const previewEditions=(.*?);/)[1]);
 assert.deepEqual(catalog,Object.fromEntries(editions.map(e=>[e.id,e.name])));
});
test('share card contains only allowlisted catalog and story, with direct discovery link',()=>{
 const model=publicMatchCard('000001-N','1');assert.ok(model);
 const url=matchCardUrl({...model,bio:'private',seed:'123456789'},'https://islands-kappa.vercel.app');
 assert.equal(url,cardUrls(model).page);assert.ok(!url.includes('private')&&!url.includes('123456789'));
 const html=cardHtml(model);assert.match(html,/fc:miniapp/);assert.match(html,/\?find=1/);assert.match(html,/NOT PROOF OF OWNERSHIP|not proof of ownership/i);assert.ok(!html.includes('/drafts/'));
 for(const [id,theme] of [['000000-N','1'],['000001-N','99'],['000001-N','1<script>'],[['000001-N'],'1']])assert.equal(publicMatchCard(id,theme),null);
});
test('actual PNG is a 1200x800 share image',async()=>{
 const png=await cardPng(publicMatchCard('000001-N','1'));const m=await sharp(png).metadata();
 assert.equal(m.format,'png');assert.equal(m.width,1200);assert.equal(m.height,800);
});

test('world cards support real non-NFT records and reject unknown IDs',()=>{const rows=JSON.parse(readFileSync(new URL('../public/data/world-islands.json',import.meta.url),'utf8'));const model=rows.slice(0,100).map(r=>publicMatchCard(r.sourceId,'0')).find(Boolean);assert.ok(model);assert.match(model.id,/^geonames:/);assert.match(matchCardUrl(model,'https://islands-kappa.vercel.app'),/geonames%3A/);assert.equal(publicMatchCard('geonames:999999999999','0'),null);});

test('shared profile color theme is finite and survives canonical card URL and PNG rendering',async()=>{
 const model=publicMatchCard('000001-N','1','blue,orange');assert.deepEqual(model.palette,['blue','orange']);
 const url=new URL(matchCardUrl({...model,bio:'private',seed:'123456789'},'https://islands-kappa.vercel.app'));assert.equal(url.searchParams.get('colors'),'blue,orange');assert.equal(url.href,cardUrls(model).page);assert.ok(!url.href.includes('private')&&!url.href.includes('123456789'));
 assert.equal(publicMatchCard('000001-N','1','red,<script>'),null);assert.equal(publicMatchCard('000001-N','1','red,red'),null);assert.equal(publicMatchCard('000001-N','1',['red']),null);
 const m=await sharp(await cardPng(model)).metadata();assert.equal(m.width,1200);assert.equal(m.height,800);
});

test('share image uses all five atlas colors and vector glyphs without installed fonts',()=>{
 for(const [theme,color] of [['signal-red','#fa1b0b'],['golden-sand','#e4b84e'],['ocean-blue','#85c9d8'],['sage-green','#a7c993'],['lavender-stone','#c6b5df']]){
  const model=publicMatchCard('000001-N','1','blue',theme),svg=cardSvg(model);
  assert.ok(svg.includes('fill="'+color+'"'));assert.doesNotMatch(svg,/<text|font-family/);
  const url=new URL(cardUrls(model).image);assert.equal(url.searchParams.get('appearance'),theme);assert.equal(url.searchParams.get('v'),'2');
  assert.match(svg,/<path transform="translate\(/);
 }
});

test('X opens a prefilled composer with exactly the same private-data-free personalized match card',()=>{
 const origin='https://islands-kappa.vercel.app',model=publicMatchCard('000001-N','1','blue,orange','ocean-blue');
 const match={...model,bio:'private biography',activity:'private casts',seed:'123456789'};
 const intent=new URL(matchXShareUrl(match,origin));
 assert.equal(intent.origin,'https://x.com');assert.equal(intent.pathname,'/intent/tweet');
 assert.equal(intent.searchParams.get('url'),matchCardUrl(match,origin));
 assert.ok(intent.searchParams.get('text').includes(model.name));
 assert.ok(intent.searchParams.get('text').includes(model.story.title));
 assert.ok(!intent.href.includes('private')&&!intent.href.includes('123456789'));
 const html=cardHtml(model);
 assert.match(html,/name="twitter:card" content="summary_large_image"/);
 assert.ok(html.includes('name="twitter:title"')&&html.includes('name="twitter:description"'));
 assert.ok(html.includes('name="twitter:image"')&&html.includes('name="twitter:image:alt"'));
 const rows=JSON.parse(readFileSync(new URL('../public/data/world-islands.json',import.meta.url),'utf8'));
 const world=rows.slice(0,100).map(row=>publicMatchCard(row.sourceId,'0')).find(Boolean);assert.ok(world);
 assert.equal(new URL(new URL(matchXShareUrl(world,origin)).searchParams.get('url')).searchParams.get('id'),world.id);
});
