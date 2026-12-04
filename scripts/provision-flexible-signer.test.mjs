import test from 'node:test';
import assert from 'node:assert/strict';
import {provision,NAME,ARGS} from './provision-flexible-signer.mjs';
test('only secret stdin; public address only in output, production only, never overwrite',()=>{
 const fixture='synthetic-test-secret',address='0x0000000000000000000000000000000000001234',logs=[];
 const result=provision({generate:()=>fixture,derive:s=>{assert.equal(s,fixture);return {address};},notify:s=>logs.push(s),run:(cmd,args,opts)=>{assert.equal(cmd,'vercel');assert.deepEqual(args,['env','add',NAME,'production','--type','secret']);assert.equal(opts.input,fixture+'\n');assert.deepEqual(opts.stdio,['pipe','pipe','pipe']);assert.ok(!args.includes('--force'));return {status:0,stdout:fixture};}});
 assert.equal(result,address);assert.ok(logs.join(' ').includes(address));assert.ok(!logs.join(' ').includes(fixture));
});
test('uncertain provisioning never exposes CLI output or automatically retries',()=>{
 let attempts=0;assert.throws(()=>provision({generate:()=> 'synthetic',derive:()=>({address:'0x0000000000000000000000000000000000001234'}),notify:()=>{},run:()=>{attempts++;return {status:1,stderr:'synthetic'};}}),/failed or uncertain/);assert.equal(attempts,1);
});
