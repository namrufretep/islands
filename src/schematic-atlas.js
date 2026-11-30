// Deliberately schematic geography, no external map tiles. Coordinates are
// equirectangular; all markers and land use the same reversible projection.
export const WIDTH=720,HEIGHT=360;
export const wrap=(x,w=WIDTH)=>((x%w)+w)%w;
export function project(lat,lon,south=false){const x=wrap((lon+180)*2),y=180-lat*2;return south?[wrap(WIDTH-x),HEIGHT-y]:[x,y]}
export function flipCenter(x,y){return [wrap(WIDTH-x),HEIGHT-y]}
export function viewBounds(cx,cy,width,height){return [wrap(cx)-width/2,Math.max(0,Math.min(HEIGHT-height,cy-height/2)),width,height]}
export function markerCopies(x){return [-WIDTH,0,WIDTH].map(d=>x+d)}
// Approximate continent silhouettes, in lon/lat degrees; not survey coastlines.
export const LAND=[
[[-168,66],[-149,71],[-130,65],[-126,50],[-124,39],[-117,32],[-106,23],[-97,19],[-86,21],[-83,11],[-77,8],[-82,18],[-90,29],[-81,25],[-75,36],[-66,45],[-56,49],[-61,57],[-76,63],[-84,73],[-108,73],[-125,73],[-144,62]],
[[-81,12],[-66,11],[-51,4],[-35,-7],[-40,-20],[-52,-32],[-65,-49],[-70,-55],[-76,-41],[-72,-22],[-80,-5]],
[[-73,77],[-55,83],[-31,81],[-18,72],[-30,61],[-48,60],[-61,67]],
[[-10,36],[-10,46],[0,51],[8,55],[5,62],[20,71],[32,69],[44,66],[60,70],[85,74],[110,74],[135,72],[160,67],[180,65],[180,53],[166,53],[150,48],[140,42],[130,42],[122,30],[120,21],[107,11],[103,2],[97,8],[91,22],[82,9],[75,8],[68,23],[57,26],[51,13],[44,15],[35,29],[27,35],[16,39],[5,43],[-1,36]],
[[-17,34],[2,37],[17,34],[32,31],[43,12],[51,11],[42,-5],[36,-19],[29,-34],[18,-35],[11,-23],[5,-7],[-6,4],[-16,15]],
[[113,-22],[123,-15],[136,-13],[143,-12],[151,-23],[154,-29],[146,-39],[132,-34],[116,-35]],
[[166,-35],[178,-37],[175,-43],[168,-47],[166,-44],[173,-38]],
[[130,34],[138,35],[143,44],[146,43],[141,33],[134,30]],
[[-10,50],[-5,58],[0,58],[2,52],[-5,50]],
[[-25,64],[-15,66],[-13,63],[-22,63]],
[[43,-13],[50,-15],[48,-26],[44,-25]],
[[95,5],[104,0],[106,-6],[101,-5],[95,1]],
[[108,6],[119,7],[119,-4],[111,-5]],
[[106,-6],[116,-7],[114,-9],[106,-8]],
[[130,-3],[141,-2],[151,-6],[146,-10],[137,-6]],
[[-85,23],[-75,21],[-77,19],[-84,21]],
[[-180,65],[-170,66],[-170,58],[-180,53]],
[[-180,-72],[-150,-75],[-120,-73],[-90,-75],[-65,-64],[-50,-75],[-20,-71],[15,-70],[45,-67],[80,-70],[115,-66],[145,-68],[180,-72],[180,-90],[-180,-90]]
];
const NS='http://www.w3.org/2000/svg';
function node(tag,attrs={}){const el=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));return el}
export function createSchematicAtlas(host,{south=false,onSelect}={}){
 let cx=WIDTH/2,cy=HEIGHT/2,zoom=1,rows=[],drag=null,ignoreClick=false;
 const svg=node('svg',{role:'group','aria-label':'Schematic interactive world map',tabindex:0});
 const scene=node('g'),popup=document.createElement('div'),controls=document.createElement('div');
 popup.className='schematic-popup';popup.hidden=true;
 controls.className='schematic-map-controls';
 for(const [label,d] of [['+',1],['−',-1]]){
  const b=document.createElement('button');b.type='button';b.textContent=label;b.setAttribute('aria-label',d>0?'Zoom in':'Zoom out');b.onclick=()=>changeZoom(d);controls.append(b);
 }
 host.replaceChildren(svg,controls,popup);
 const dimensions=()=>{const r=host.getBoundingClientRect();const ratio=r.width/Math.max(1,r.height);const h=Math.min(HEIGHT,WIDTH/Math.max(.1,ratio))/zoom;return [h*ratio,h]};
 function layout(){const [w,h]=dimensions();const b=viewBounds(cx,cy,w,h);svg.setAttribute('viewBox',b.join(' '));cy=b[1]+h/2;}
 function render(){
  scene.replaceChildren();
  for(const d of [-WIDTH,0,WIDTH]){
   const g=node('g',{transform:'translate('+d+' 0)'});
   g.append(node('rect',{width:WIDTH,height:HEIGHT,fill:'#c6d9d4'}));
   for(let x=0;x<=WIDTH;x+=60)g.append(node('path',{d:'M'+x+' 0V360',class:'atlas-grid-line'}));
   for(let y=0;y<=HEIGHT;y+=60)g.append(node('path',{d:'M0 '+y+'H720',class:'atlas-grid-line'}));
   const land=node('g',{transform:south?'rotate(180 360 180)':''});
   for(const poly of LAND)land.append(node('polygon',{points:poly.map(([lon,lat])=>[(lon+180)*2,180-lat*2].join(',')).join(' '),class:'atlas-land'}));
   g.append(land);
   for(const row of rows){const [name,, ,lat,lon]=row;if(!Number.isFinite(lat)||!Number.isFinite(lon))continue;const [x,y]=project(lat,lon,south);
    const marker=node('circle',{cx:x,cy:y,r:3.3/zoom,class:'atlas-marker',tabindex:d===0?0:-1,role:'button','aria-label':name});
    marker.addEventListener('click',()=>{if(!ignoreClick)open(row)});
    marker.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open(row)}});
    const title=node('title');title.textContent=name;marker.append(title);g.append(marker);
   }
   scene.append(g);
  }
  layout();
 }
 function open(row){popup.replaceChildren();const title=document.createElement('strong'),sub=document.createElement('span'),button=document.createElement('button'),close=document.createElement('button');title.textContent=row[0];sub.textContent=row[1];button.textContent='Open island details';button.type='button';button.onclick=()=>{popup.hidden=true;onSelect(row)};close.textContent='×';close.type='button';close.className='schematic-popup-close';close.setAttribute('aria-label','Close island details');close.onclick=()=>popup.hidden=true;popup.append(close,title,sub,button);popup.hidden=false;}
 function changeZoom(delta){zoom=Math.max(1,Math.min(12,zoom*Math.pow(1.5,delta)));popup.hidden=true;render()}
 svg.append(scene);
 svg.addEventListener('pointerdown',e=>{if(e.button!==0)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,cx,cy,moved:false};ignoreClick=false;});
 svg.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.moved&&Math.hypot(dx,dy)<5)return;if(!drag.moved){drag.moved=true;svg.setPointerCapture(e.pointerId)}const [w,h]=dimensions(),r=svg.getBoundingClientRect();cx=wrap(drag.cx-dx*w/r.width);cy=drag.cy-dy*h/r.height;popup.hidden=true;layout()});
 function end(e){if(!drag||drag.id!==e.pointerId)return;ignoreClick=drag.moved;drag=null;if(svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId)}
 svg.addEventListener('pointerup',end);svg.addEventListener('pointercancel',end);
 svg.addEventListener('keydown',e=>{if(e.target!==svg)return;const [w,h]=dimensions();if(e.key==='ArrowLeft')cx=wrap(cx-w/5);else if(e.key==='ArrowRight')cx=wrap(cx+w/5);else if(e.key==='ArrowUp')cy-=h/5;else if(e.key==='ArrowDown')cy+=h/5;else return;e.preventDefault();layout()});
 svg.addEventListener('wheel',e=>{e.preventDefault();changeZoom(e.deltaY<0?1:-1)},{passive:false});
 const observer=new ResizeObserver(()=>layout());observer.observe(host);
 return {resize:layout,setRows(next){rows=next;popup.hidden=true;render()},setSouth(next){if(south===next)return;[cx,cy]=flipCenter(cx,cy);south=next;popup.hidden=true;render()}};
}
