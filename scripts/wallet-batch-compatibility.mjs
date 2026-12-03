// Read-only compatibility investigation. No authorization, wallet requests, or broadcast.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {parseAbi,decodeFunctionData,encodeFunctionData,decodeAbiParameters,encodeAbiParameters,keccak256} from 'viem';
import {rewardClients} from '../server/reward-evidence.js';
import {exactPilotCalls} from '../public/inventory-pilot-review/pilot.js';
const owner='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1',collection='0x2121444f90756f6de90098d361294083522435a9',pool='0x948eb460cd293ea453e945fcbb6239cea5020caf',pilot='0x3d93b382e504ef0219eedb43bd93ab35d28c1da8f00dce2f908d4dd0d1ec4943';
const assert=(x,m)=>{if(!x)throw Error(m);};
const norm=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():typeof v==='string'&&v.startsWith('0x')?v.toLowerCase():v);
const eq=(a,b,m)=>assert(norm(a)===norm(b),m);
const plan=JSON.parse(await readFile('/tmp/batches/remaining-inventory-batches.json'));
assert(plan.collection===collection&&plan.owner===owner&&plan.publicMintApproved===false,'Wrong plan');
const checkAbi=parseAbi(['function owner() view returns (address)','function keyMintEnabled() view returns (bool)','function randomMintEnabled() view returns (bool)','function issuedCount() view returns (uint256)','function pendingDraws() view returns (uint256)','function availableInPool(bytes32) view returns (uint256)','function editions(uint256) view returns (bytes32,bytes32)']);
const executeAbi=parseAbi(['function execute(bytes32 mode, bytes executionCalldata) payable']);
const tuple=[{type:'tuple[]',components:[{name:'target',type:'address'},{name:'value',type:'uint256'},{name:'callData',type:'bytes'}]}];
const zero='0x'+'0'.repeat(64),clients=rewardClients(process.env.ISLANDS_BASE_RPC_A,process.env.ISLANDS_BASE_RPC_B);
const heads=await Promise.all(clients.map(c=>c.getBlockNumber()));const blockNumber=heads.reduce((a,b)=>a<b?a:b);
const results=await Promise.all(clients.map(async c=>{
 eq(await c.getChainId(),8453,'Wrong chain');
 const b=await c.getBlock({blockNumber}),nonce=await c.getTransactionCount({address:owner,blockTag:'latest'}),pending=await c.getTransactionCount({address:owner,blockTag:'pending'});
 eq(nonce,18394,'Unexpected nonce after rejected 32 calls');eq(pending,nonce,'Pending transaction');
 const checks=[['owner',[],owner],['keyMintEnabled',[],false],['randomMintEnabled',[],false],['issuedCount',[],0n],['pendingDraws',[],0n],['availableInPool',[zero],2n],...Array.from({length:8},(_,i)=>['editions',[BigInt(i+3)],[zero,zero]])];
 for(let i=0;i<checks.length;i+=7){const page=checks.slice(i,i+7);const values=await c.multicall({contracts:page.map(([functionName,args])=>({address:collection,abi:checkAbi,functionName,args})),blockNumber,allowFailure:false});page.forEach(([name,args,expected],j)=>eq(values[j],expected,'Unexpected '+name+' '+args));}
 eq(keccak256(await c.getBytecode({address:collection,blockNumber})),'0x2a168d1bef46e4e87ef18402802d722e2b83d6e336829e3f0432d39e40b1a5a9','Collection code');
 eq(keccak256(await c.getBytecode({address:pool,blockNumber})),'0xb7f98f94d0771543e5024a95d5a30f86a7301c387e7cc051ef8f22b31c0d0df4','Pool code');
 const tx=await c.getTransaction({hash:pilot});eq(tx.from,owner,'Pilot sender');eq(tx.to,owner,'Pilot destination');
 const code=await c.getBytecode({address:owner,blockNumber});assert(/^0xef0100[0-9a-f]{40}$/i.test(code),'No existing EIP7702 delegation');
 const atPilot=await c.getBytecode({address:owner,blockNumber:tx.blockNumber});eq(code,atPilot,'Wallet delegation changed');
 const implementation='0x'+code.slice(8);const impl=await c.getBytecode({address:implementation,blockNumber});assert(impl&&impl!=='0x','No wallet implementation');
 const baseEvidence={blockHash:b.hash,nonce,implementation:implementation.toLowerCase(),implementationCodeHash:keccak256(impl),pilotSelector:tx.input.slice(0,10)};
 console.log(norm({status:'rejected_group_reconciled',...baseEvidence}));
 const d=decodeFunctionData({abi:executeAbi,data:tx.input});const [mode,encoded]=d.args;
 eq(mode,'0x01'+'00'.repeat(31),'Unexpected execution mode');
 const [decoded]=decodeAbiParameters(tuple,encoded);const original=decoded.map(x=>({to:x.target.toLowerCase(),value:'0x'+x.value.toString(16),data:x.callData}));
 eq(original,exactPilotCalls(),'Pilot calldata differs');
 const tests=[];
 for(const groups of [[plan.groups[0]],[plan.groups[0],plan.groups[1]],[plan.groups[0],plan.groups[1],plan.groups[2]]]){
  const calls=groups.flatMap(g=>{assert(createHash('sha256').update(JSON.stringify(g.calls)).digest('hex')===g.callDigestSha256,'Group digest changed');return g.calls;});
  assert(calls.every(x=>x.to===collection&&x.value==='0x0'),'Unexpected target or ETH transfer');
  const data=encodeFunctionData({abi:executeAbi,functionName:'execute',args:[mode,encodeAbiParameters(tuple,[calls.map(x=>({target:x.to,value:0n,callData:x.data}))])]});
  try{await c.call({account:owner,to:owner,data,value:0n,blockNumber});const gas=await c.estimateGas({account:owner,to:owner,data,value:0n,blockNumber});tests.push({calls:calls.length,editions:calls.length/4,gas:gas.toString(),calldataBytes:(data.length-2)/2,simulation:'pass'});}catch(e){tests.push({calls:calls.length,simulation:'failed',error:String(e.shortMessage||e.message).slice(0,500)});}
 }
 eq((await c.getBlock({blockNumber})).hash,b.hash,'Snapshot changed');return {...baseEvidence,mode,tests};
}));
eq(results[0].implementation,results[1].implementation,'Wallet implementation mismatch');eq(results[0].implementationCodeHash,results[1].implementationCodeHash,'Wallet code mismatch');eq(results[0].blockHash,results[1].blockHash,'RPC disagreement');
const evidence={status:'read_only_compatibility_not_transaction_approval',blockNumber:blockNumber.toString(),results,limitations:['Read-only eth_call/estimateGas; no wallet preview or execution.','No new delegation, contract, private key or ownership change.','A documented supported wallet path and explicit user approval are still required; do not disguise calls or suppress wallet warnings.']};
await writeFile('/tmp/wallet-batch-compatibility.json',norm(evidence)+'\n',{flag:'wx'});console.log(norm(evidence));
