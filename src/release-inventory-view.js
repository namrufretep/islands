import {formatUnits,keccak256,stringToHex,zeroAddress,zeroHash} from 'viem';
import {planRelease,variants,inspectRelease} from './release-inventory.js';

// No production escrow or release has been approved. Never source pins from URL or storage.
const reviewedAuction=null,release=[];
const hash=s=>keccak256(stringToHex(s));
export function rehearsal(north=true,south=false){
 const item={id:530,geoId:1n,region:'Europe',north:hash('example N'),south:hash('example S')};
 const escrow='0x'+'11'.repeat(20),tokens={};
 for(const v of variants(item)){
  const bid=v.south?south:north;
  tokens[v.token]={metadata:zeroHash,image:zeroHash,region:zeroHash,eligible:false,listed:false,locked:false,
   lot:[1n,90000n,0n,false,bid?'0x'+'22'.repeat(20):zeroAddress,bid?210000n:0n]};
 }
 const state={now:1n,paid:false,random:false,pending:0n,escrow,mapping:{1:530n},tokens};
 const steps=[];
 for(let i=0;i<12;i++){
  const {next,rows}=planRelease([item],state);
  if(!next)return {steps,rows};
  const {functionName:name,args}=next;
  const row=rows.find(v=>name==='registerEdition'?v.south===args[1]:v.token===(name==='issue'?args[1]:args[0]));
  const t=tokens[row.token];
  steps.push((row.south?'South-Up':'North-Up')+' · '+name);
  switch(name){
   case 'registerEdition':t.metadata=hash(row.uri);t.image=row.image;break;
   case 'setEditionRegion':t.region=args[1];break;
   case 'setRandomEligibility':t.eligible=true;break;
   case 'setMintOffer':t.listed=true;t.offer=row.uri;break;
   case 'issue':t.owner=escrow;t.lot[2]=state.now+3600n;break;
   default:throw Error('Unknown rehearsal action');
  }
 }
 throw Error('Incomplete rehearsal');
}
export function mountReleaseInventory({root,allowed,readStatus,client,config,getWallet}){
 if(!root)return;
 root.innerHTML=`<h3>Artwork releases</h3>
 <p>Read-only · Auction payments and publication are locked. Existing mint controls are separate.</p>
 <button type="button" class="outline" data-check>Verify inventory</button>
 <p role="status" data-result></p>
 <details><summary>Rehearse a release · example only</summary>
 <p>Choose which editions have a sample 0.21 USDC bid. Publication starts a separate hour for each reserved artwork. Each successful outbid resets its clock to 60 minutes.</p>
 <label><input type="checkbox" checked data-north> North-Up reserved</label>
 <label><input type="checkbox" data-south> South-Up reserved</label>
 <p data-summary></p><ol data-steps></ol>
 <p>Example only. No signatures, payments or changes to Base.</p></details>`;
 const q=s=>root.querySelector('[data-'+s+']'),button=q('check'),result=q('result');
 let revision=0;
 function preview(){
  const {rows,steps}=rehearsal(q('north').checked,q('south').checked);
  q('summary').textContent=rows.map(v=>(v.south?'South-Up':'North-Up')+' → '+(v.reserved?'auction · '+formatUnits(v.price,6)+' USDC':'public mint')).join(' / ');
  q('steps').replaceChildren(...steps.map(s=>{const li=root.ownerDocument.createElement('li');li.textContent=s;return li;}));
 }
 q('north').onchange=q('south').onchange=preview;
 q('north').closest('details').ontoggle=()=>{if(allowed())preview();};
 function invalidate(){revision++;result.textContent='';button.disabled=false;}
 function render(){root.hidden=!allowed();if(root.hidden)invalidate();}
 button.onclick=async()=>{
  if(!allowed()||button.disabled)return;
  const id=++revision;
  button.disabled=true;result.textContent='Reading Base…';
  try{
   const s=await readStatus();
   let summary='Public pool · '+s.available+' available · '+s.pending+' pending draws. Paid mint '+(s.paid?'open':'closed')+' · Random mint '+(s.random?'open':'closed')+'. ';
   if(!reviewedAuction||!release.length)summary+='No approved auction release. Reservations have not been checked.';
   else{
    const p=await inspectRelease(client,config.collection,reviewedAuction,release,getWallet().address);
    summary+='Block '+p.blockNumber+' · '+p.rows.filter(v=>v.reserved).length+' reserved of '+p.rows.length+'. '+(p.next?'Simulated '+p.next.functionName:'All planned editions accounted for.');
   }
   if(id===revision&&allowed())result.textContent=summary;
  }catch{if(id===revision)result.textContent='Inventory check failed. No changes were made.';}
  finally{if(id===revision)button.disabled=false;}
 };
 render();
 return {render,invalidate};
}
