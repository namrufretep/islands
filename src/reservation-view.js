import {preview} from './reservation-preview.js';
const node=(tag,text,style='')=>{const el=document.createElement(tag);el.className=style;el.textContent=text;return el;};
const rules='Each orientation starts at 0.21 USDC on Base. Raise by at least 0.05 USDC. Bids continue during production. Publication starts a 60-minute clock for that edition. Each outbid resets it to 60 minutes. The winning bid includes the NFT. Network gas is separate.';
export function mountReservations(root,{geo,id}){
 const section=node('details','','panel');
 section.append(node('summary',id||geo?'Reservations · North-Up & South-Up':'Preview USDC reservations'),node('p',rules));
 root.append(section);
 preview(section);
}
