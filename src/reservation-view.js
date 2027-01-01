import {createPublicClient,createWalletClient,http,custom,parseAbi,erc20Abi,keccak256,isAddress} from 'viem';
import {base} from 'viem/chains';
import {USDC_ASSET,assertUsdcImplementation} from './usdc-payment.js';
import {OWNER_RELEASE_PIN} from './flexible-owner-release.js';
import {minimum,price,phase,countdown,amount} from './reservation-state.js';

// Closed until the reviewed deployment and runtime have both been pinned.
const address=import.meta.env.VITE_ISLANDS_RESERVATIONS_ADDRESS;
const hash=import.meta.env.VITE_ISLANDS_RESERVATIONS_RUNTIME;
const live=isAddress(address||'')&&/^0x[0-9a-f]{64}$/.test(hash||'');
const abi=parseAbi([
 'function count() view returns(uint256)','function islands(uint256) view returns(uint256)',
 'function islandFor(uint64) view returns(uint256)','function registered(uint256) view returns(bool)',
 'function lots(uint256) view returns(uint64,uint64,uint64,bool,address,uint256)',
 'function credit(address) view returns(uint256)','function withdraw()','function expire(uint256)',
 'function settle(uint256,address)','function bid(uint256,uint256,uint256,uint64)'
]);
const client=createPublicClient({chain:base,transport:http(),batch:{multicall:true}});
const read=(functionName,args=[],blockNumber)=>client.readContract({address,abi,functionName,args,blockNumber});
const node=(tag,text,style='')=>{const el=document.createElement(tag);el.className=style;el.textContent=text;return el;};
const button=(label,action)=>{const b=node('button',label,'outline');b.type='button';b.onclick=action;return b;};
const rules='Each orientation starts at 0.21 USDC on Base. Raise by at least 0.05 USDC. Bids continue during production. Publication starts a 60-minute clock for that edition. Each outbid resets it to 60 minutes. The winning bid includes the NFT. Network gas is separate.';
let pending=false;
export function mountReservations(root,{geo,id,getWallet,connect,resolve}){
 const section=node('details','','panel');
 section.append(node('summary',id||geo?'Reservations · North-Up & South-Up':'Reservations · Highest Bids & My Reservations'),node('p',rules));
 root.append(section);
 if(!live){
  section.append(node('p','Preview only · No bids or payments are open.'));
  let now=0,published=false;
  const renderers=[];
  const update=()=>renderers.forEach(render=>render());
  for(const label of ['North-Up ↑','South-Up ↓']){
   const box=node('div','','panel');let n=0n,end=0;
   const note=node('p','');
   const next=button('',()=>{n=minimum({price:n});if(published)end=now+3600;update()});
   renderers.push(()=>{
    if(now===0&&!published&&resetting){n=0n;end=0;}
    if(published&&n&&!end)end=now+3600;
    const closed=published&&now>=end;
    note.textContent=n?'Example bid · '+price(n)+' USDC'+(published?(closed?' · Sold':' · '+countdown(end,now)):''):published?'Regular mint':'Starting bid · 0.21 USDC';
    next.hidden=closed;
    next.textContent='Preview '+(n?'outbid':'bid')+' · '+price(minimum({price:n}))+' USDC';
   });
   box.append(node('strong',label),note,next);section.append(box);
  }
  let resetting=false;
  const publish=button('Preview publication',()=>{published=true;publish.disabled=true;advance.disabled=false;update()});
  const advance=button('+15 minutes',()=>{now+=900;update()});
  advance.disabled=true;
  section.append(publish,advance,button('Reset preview',()=>{published=false;now=0;resetting=true;update();resetting=false;publish.disabled=false;advance.disabled=true}));
  update();
  return;
 }
 section.append(node('p','Outbid funds are available for withdrawal. If unpublished 30 days after opening, release the refund with Expire. Verify the island and edition before bidding. Not externally audited.'));
 const list=node('div',''),status=node('p','');status.setAttribute('role','status');
 let mine=false,version=0,timer;
 const overview=!geo&&!id;
 if(overview)section.append(button('Highest Bids',()=>{mine=false;refresh()}),button('My Reservations',()=>{mine=true;refresh()}));
 section.append(button('Refresh',()=>refresh()),status,list);
 async function verify(){
  const block=await client.getBlock();
  const [code,collection]=await Promise.all([address,OWNER_RELEASE_PIN.collection].map(a=>client.getBytecode({address:a,blockNumber:block.number})));
  if(!code||keccak256(code)!==hash||!collection||keccak256(collection)!==OWNER_RELEASE_PIN.collectionCodeHash)throw Error('Contract verification failed.');
  return block;
 }
 async function send(action,args,account){
  if(pending)return;
  pending=true;let tx;
  try{
   status.textContent='Checking Base and simulating…';
   const {provider,address:current}=getWallet();
   if(!provider||!account||current?.toLowerCase()!==account.toLowerCase()){connect();return;}
   const wallet=createWalletClient({chain:base,transport:custom(provider)});
   if(await wallet.getChainId()!==8453||(await wallet.getAddresses())[0]?.toLowerCase()!==account.toLowerCase())throw Error('Select your connected account on Base and refresh.');
   const block=await verify();
   let request={account,address,abi,functionName:action,args};
   if(action==='bid'){
    await assertUsdcImplementation(client,USDC_ASSET,block.number);
    const token={address:USDC_ASSET.address,abi:erc20Abi};
    const allowance=await client.readContract({...token,functionName:'allowance',args:[account,address]});

    if(allowance<args[1]){
     const [,until,end,closed,bidder,previous]=await read('lots',[args[0]]);
     if(closed||previous!==args[2]||end!==args[3]||block.timestamp>=(end||until)||bidder.toLowerCase()===account.toLowerCase()||(!previous&&await read('registered',[args[0]])))throw Error('Refresh the auction first.');
     request={...token,account,functionName:'approve',args:[address,args[1]]};
    }
   }
   const {request:checked}=await client.simulateContract(request);
   status.textContent=request.functionName==='approve'?'Approve only the displayed amount. You will need to place the bid separately.':'Review '+action+' in your wallet.';
   tx=await wallet.writeContract(checked);
   status.textContent='Submitted '+tx+' · Do not resubmit.';
   const receipt=await client.waitForTransactionReceipt({hash:tx,confirmations:2,timeout:90000});
   if(receipt.status!=='success')throw Error('Transaction reverted.');
   await refresh();
   status.textContent=request.functionName==='approve'?'Approval complete. Review the price and place your bid.':'Confirmed · '+tx;
  }catch(e){status.textContent=tx?'Check this receipt on BaseScan before retrying · '+tx:(e.shortMessage||e.message);}
  finally{pending=false}
 }
 async function refresh(){
  const seq=++version;
  clearInterval(timer);list.replaceChildren();status.textContent='Checking Base…';
  try{
   const block=await verify(),at=block.number,start=performance.now();
   const now=()=>Number(block.timestamp)+Math.floor((performance.now()-start)/1000);
   const account=getWallet().address;
   const ids=[];
   if(overview){
    const count=Number(await read('count',[],at));
    for(let i=0;i<count;i+=40)ids.push(...await Promise.all(Array.from({length:Math.min(count-i,40)},(_,j)=>read('islands',[BigInt(i+j)],at))));
   }else ids.push(id?BigInt(id):await read('islandFor',[BigInt(geo)],at));
   const records=[];
   for(let i=0;i<ids.length;i+=20){
    if(seq!==version)return;
    const batch=ids.slice(i,i+20).filter(Boolean).flatMap(n=>[n*2n-1n,n*2n]);
    records.push(...await Promise.all(batch.map(async token=>{
     const [source,until,end,closed,bidder,value]=await read('lots',[token],at);
     const registered=source&&!value?await read('registered',[token],at):false;
     return {source,token,registered,deliverBy:Number(until),endsAt:Number(end),closed,bidder,price:value};
    })));
   }
   const balance=account?await read('credit',[account],at):0n;
   if(seq!==version)return;
   status.textContent='';
   if(!account)list.append(button('Connect wallet',connect));
   if(balance)list.append(button('Withdraw · '+price(balance)+' USDC',()=>send('withdraw',[],account)));
   const clocks=[];let shown=0;
   for(const lot of records.sort((a,b)=>a.price===b.price?0:a.price>b.price?-1:1)){
    const own=account&&lot.bidder.toLowerCase()===account.toLowerCase();
    if(!lot.source||(mine&&!own)||(overview&&!mine&&lot.closed))continue;
    shown++;
    const card=node('article','','panel'),state=phase(lot,now());
    const title=resolve(String(lot.source))||'GeoNames '+lot.source;
    card.append(node('strong',title+' · '+(lot.token%2n?'North-Up ↑':'South-Up ↓')),node('p',state+' · #'+lot.token));
    if(lot.price)card.append(node('p',price(lot.price)+' USDC · '+(own?'Your bid':lot.bidder.slice(0,6)+'…'+lot.bidder.slice(-4))));
    if(['Open','Reserved','Final hour'].includes(state)){
     const clock=node('p','');card.append(clock);
     clocks.push(()=>{clock.textContent=lot.endsAt?'Time left · '+countdown(lot.endsAt,now()):'Publish by '+new Date(lot.deliverBy*1000).toLocaleString()});
     if(!own&&account){
      const field=node('input','');field.inputMode='decimal';field.value=price(minimum(lot));field.setAttribute('aria-label','USDC bid for token '+lot.token);
      card.append(field,button(lot.price?'Outbid · USDC':'Reserve · USDC',()=>{
       try{const value=amount(field.value,minimum(lot));if(confirm('Bid '+price(value)+' USDC for '+title+' · '+(lot.token%2n?'North-Up':'South-Up')+'? An approval may be required first.'))send('bid',[lot.token,value,lot.price,BigInt(lot.endsAt)],account)}
       catch(e){status.textContent=e.message}
      }));
     }
    }else if(!lot.closed&&account&&state==='Ended')card.append(button('Deliver to winner',()=>send('settle',[lot.token,lot.bidder],account)));
    else if(!lot.closed&&account&&state==='Expired'&&lot.price)card.append(button('Expire & credit refund',()=>send('expire',[lot.token],account)));
    list.append(card);
   }
   if(!shown)list.append(node('p',mine?'No leading bids or completed reservations.':'No reservations open here.'));
   clocks.forEach(fn=>fn());
   timer=setInterval(()=>{
    if(!section.isConnected||!section.open){clearInterval(timer);return;}
    if(!pending&&!list.contains(document.activeElement)&&performance.now()-start>20000){refresh();return;}
    clocks.forEach(fn=>fn());
   },1000);
  }catch(e){if(seq===version)status.textContent=e.shortMessage||e.message}
 }
 section.ontoggle=()=>{if(section.open)refresh();else{version++;clearInterval(timer)}};
}
