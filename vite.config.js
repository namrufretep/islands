import {defineConfig} from 'vite';
import {fileURLToPath} from 'node:url';
import {farcasterPreviewPlugin} from './scripts/farcaster-preview.mjs';
export default defineConfig({
 plugins:[farcasterPreviewPlugin()],
 build:{rollupOptions:{input:{
  main:fileURLToPath(new URL('./index.html',import.meta.url)),
  testnet:fileURLToPath(new URL('./testnet/index.html',import.meta.url)),
  ...(process.env.VERCEL_ENV==='preview'?{stagingCheck:fileURLToPath(new URL('./staging-check/index.html',import.meta.url))}:{})
 }}}
});
