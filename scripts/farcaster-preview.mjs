import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
export const previewDomain="islands-git-launch-collector-pool-wishlist-namrufretep1.vercel.app";
export const productionDomain='islands-kappa.vercel.app';
const association={
  "header": "eyJmaWQiOjY0OTM2MCwidHlwZSI6ImN1c3RvZHkiLCJrZXkiOiIweEZmYmI1YmE0NzhFNTFkZDRjMWJiZGZiMTREZDkxMjVDNUQ4YTQ3YmQifQ",
  "payload": "eyJkb21haW4iOiJpc2xhbmRzLWdpdC1sYXVuY2gtY29sbGVjdG9yLXBvb2wtd2lzaGxpc3QtbmFtcnVmcmV0ZXAxLnZlcmNlbC5hcHAifQ",
  "signature": "4FncE20oULDkJPM0WAzLuqSXrLJqnD/uqQN7G9/yp6xrzbtGLjEGbixGSj/BPHSv09eIEwF3dsN37cinlCPkWhw="
};
const original=JSON.parse(readFileSync(new URL('../public/.well-known/farcaster.json',import.meta.url),'utf8'));
export function isFarcasterPreview(env={}){
 return env.VERCEL_ENV==='preview'&&env.VERCEL_BRANCH_URL===previewDomain;
}
export function previewManifest(){
 const payload=JSON.parse(Buffer.from(association.payload,'base64url').toString('utf8'));
 if(payload.domain!==previewDomain)throw Error('Preview manifest domain mismatch');
 const manifest=JSON.parse(JSON.stringify(original).replaceAll(productionDomain,previewDomain));
 manifest.accountAssociation={...association};
 manifest.miniapp.name='ISLANDS Preview';
 return manifest;
}
export function previewHtml(html){
 return html.replaceAll(productionDomain,previewDomain).replaceAll('Explore ISLANDS','Test ISLANDS').replaceAll('"name":"ISLANDS"','"name":"ISLANDS Preview"');
}
export function farcasterPreviewPlugin(env=process.env){
 const active=isFarcasterPreview(env);
 let config;
 return {name:'islands-farcaster-preview',apply:'build',
 configResolved(value){config=value;},
 transformIndexHtml(html,ctx){return active&&ctx.path==='/index.html'?previewHtml(html):html;},
 closeBundle(){
 if(!active)return;
 const path=resolve(config.root,config.build.outDir,'.well-known/farcaster.json');
 mkdirSync(dirname(path),{recursive:true});
 writeFileSync(path,JSON.stringify(previewManifest(),null,2)+'\n');
 console.log('Prepared Farcaster manifest for '+previewDomain);
 }};
}
