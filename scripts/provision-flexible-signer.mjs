// Local operator only: never run in CI, never print or persist the secret locally.
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {createInterface} from 'node:readline/promises';
import {stdin,stdout} from 'node:process';
import {generatePrivateKey,privateKeyToAccount} from 'viem/accounts';
import {pathToFileURL} from 'node:url';
export const NAME='ISLANDS_FLEXIBLE_SIGNER_PRIVATE_KEY';
export const ARGS=Object.freeze(['env','add',NAME,'production','--type','secret']);
export function provision({generate=generatePrivateKey,derive=privateKeyToAccount,run=spawnSync,notify=console.log}={}){
 const secret=generate();
 const address=derive(secret).address;
 if(!/^0x[0-9a-f]{40}$/i.test(address)||['0xfc5708cb64604dcf6f62de5d63a051ed577e10c1','0xa974c0e96393c6daf054fe0d7a9f16112eac0c8f','0x0f9cc51fe4d2196be5be4268a2f9bef55c3cc3ab'].includes(address.toLowerCase()))throw Error('Invalid restricted signer');
 notify('PUBLIC SIGNER ADDRESS: '+address);
 // No arguments, shell history, file, inherited output or debug logs may contain the private key.
 // Never force-overwrite an existing production secret. Suppress CLI output because it is untrusted.
 let result;
 try{result=run('vercel',[...ARGS],{input:secret+'\n',encoding:'utf8',stdio:['pipe','pipe','pipe'],timeout:60000,windowsHide:true});}
 catch{throw Error('Secret provisioning uncertain. Inspect Vercel settings; do not generate another signer until reconciled.');}
 if(result?.status!==0||result.error)throw Error('Secret provisioning failed or uncertain. Check whether the named Production Secret already exists; do not repeat until reconciled.');
 notify('Vercel CLI reported success. Verify the Production Secret exists. No contract configuration or mint activation performed.');
 return address;
}
async function main(){
 if(process.env.CI||!stdin.isTTY||!stdout.isTTY)throw Error('Use an authenticated local terminal, never CI or a remote shared shell.');
 const project=JSON.parse(readFileSync('.vercel/project.json','utf8'));
 if(project.projectName!=='islands'||!project.projectId||!project.orgId)throw Error('Link the correct ISLANDS Vercel project first.');
 console.log('Linked project: '+project.projectName+'; project ID: '+project.projectId+'; org ID: '+project.orgId);
 const rl=createInterface({input:stdin,output:stdout});let confirmation;
 try{confirmation=await rl.question('Confirm the displayed project and that no '+NAME+' Production Secret exists. Type CREATE ISLANDS SIGNER: ');}finally{rl.close();}
 if(confirmation!=='CREATE ISLANDS SIGNER'){console.log('Cancelled. No key created.');return;}
 provision();
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(e.message);process.exitCode=1;});
