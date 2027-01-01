import {minimum,price,countdown} from './reservation-state.js';
const node=(tag,text,style='')=>{const el=document.createElement(tag);el.className=style;el.textContent=text;return el;};
const button=(label,action)=>{const b=node('button',label,'outline');b.type='button';b.onclick=action;return b;};
const rules='Each orientation starts at 0.21 USDC on Base. Raise by at least 0.05 USDC. Bids continue during production. Publication starts a 60-minute clock for that edition. Each outbid resets it to 60 minutes. The winning bid includes the NFT. Network gas is separate.';
export function preview(section){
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
}
