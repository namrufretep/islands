import {defineConfig} from 'vite';
import {fileURLToPath} from 'node:url';
export default defineConfig({
 build:{rollupOptions:{input:{
  main:fileURLToPath(new URL('./index.html',import.meta.url)),
  testnet:fileURLToPath(new URL('./testnet/index.html',import.meta.url)),
  ...(process.env.VERCEL_ENV==='preview'?{stagingCheck:fileURLToPath(new URL('./staging-check/index.html',import.meta.url))}:{})
 }}}
});
