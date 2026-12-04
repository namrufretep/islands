import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {isFarcasterPreview,previewDomain,productionDomain,previewManifest,previewHtml,farcasterPreviewPlugin} from '../scripts/farcaster-preview.mjs';
test('exact preview branch receives its own manifest and launch links; production is unaffected',()=>{
 const env={VERCEL_ENV:'preview',VERCEL_BRANCH_URL:previewDomain};
 assert.ok(isFarcasterPreview(env));
 for(const other of [{},{...env,VERCEL_ENV:'production'},{...env,VERCEL_BRANCH_URL:'other.vercel.app'}])assert.equal(isFarcasterPreview(other),false);
 const original=JSON.parse(readFileSync(new URL('../public/.well-known/farcaster.json',import.meta.url),'utf8'));
 const manifest=previewManifest();
 assert.equal(JSON.parse(Buffer.from(manifest.accountAssociation.payload,'base64url')).domain,previewDomain);
 assert.equal(JSON.parse(Buffer.from(original.accountAssociation.payload,'base64url')).domain,productionDomain);
 assert.equal(manifest.accountAssociation.header,original.accountAssociation.header);
 assert.notEqual(manifest.accountAssociation.signature,original.accountAssociation.signature);
 for(const key of ['homeUrl','iconUrl','splashImageUrl'])assert.equal(new URL(manifest.miniapp[key]).hostname,previewDomain);
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.ok(previewHtml(html).includes(previewDomain));assert.ok(!previewHtml(html).includes(productionDomain));
 const root=mkdtempSync(join(tmpdir(),'islands-preview-'));
 try{
 const plugin=farcasterPreviewPlugin(env);
 plugin.configResolved({root,build:{outDir:'dist'}});
 plugin.closeBundle();
 assert.deepEqual(JSON.parse(readFileSync(join(root,'dist/.well-known/farcaster.json'),'utf8')),manifest);
 const prod=farcasterPreviewPlugin({...env,VERCEL_ENV:'production'});
 assert.equal(prod.transformIndexHtml(html,{path:'/index.html'}),html);
 }finally{rmSync(root,{recursive:true,force:true});}
});
