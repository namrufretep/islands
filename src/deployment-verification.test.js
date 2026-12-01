import test from 'node:test';
import assert from 'node:assert/strict';
import {keccak256} from 'viem';
import {verifyRuntimeTemplate} from './deployment-verification.js';
test('only compiler-declared immutable ranges may differ from verified runtime',()=>{const template='0x60000000ff',refs={'7':[{start:1,length:3}]};assert.equal(verifyRuntimeTemplate('0x60123456ff',template,refs),keccak256('0x60123456ff'));assert.throws(()=>verifyRuntimeTemplate('0x60123456fe',template,refs));assert.throws(()=>verifyRuntimeTemplate('0x601234ff',template,refs));assert.throws(()=>verifyRuntimeTemplate('0x60123456ff',template,{'7':[{start:2,length:4}]}));});
