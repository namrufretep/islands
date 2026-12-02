// Deterministic straight-edge pictograms derived from actual catalog shorelines.
// Return null rather than fabricate an outline for missing or ambiguous geometry.
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const area=p=>Math.abs(p.reduce((v,a,i)=>{const b=p[(i+1)%p.length];return v+a[0]*b[1]-a[1]*b[0]},0))/2;
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const segmentDistance=(p,a,b)=>{const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));return dist(p,[a[0]+t*dx,a[1]+t*dy]);};
function simple(p){
 if(p.length<4||p.some((a,i)=>dist(a,p[(i+1)%p.length])<1e-8||Math.abs(cross(p[(i+p.length-1)%p.length],a,p[(i+1)%p.length]))<1e-10))return false;
 for(let i=0;i<p.length;i++)for(let j=i+2;j<p.length;j++){
  if(i===0&&j===p.length-1)continue;
  const a=p[i],b=p[(i+1)%p.length],c=p[j],d=p[(j+1)%p.length];
  if(cross(a,b,c)*cross(a,b,d)<=0&&cross(c,d,a)*cross(c,d,b)<=0&&Math.max(Math.min(a[0],b[0]),Math.min(c[0],d[0]))<=Math.min(Math.max(a[0],b[0]),Math.max(c[0],d[0]))&&Math.max(Math.min(a[1],b[1]),Math.min(c[1],d[1]))<=Math.min(Math.max(a[1],b[1]),Math.max(c[1],d[1])))return false;
 }return true;
}
export function islandOutline(geometry){
 const rings=geometry?.type==='Polygon'?[geometry.coordinates?.[0]]:geometry?.type==='MultiPolygon'?geometry.coordinates?.map(p=>p[0]):[];
 if(!rings?.length)return null;
 const projected=rings.filter(r=>Array.isArray(r)&&r.length>=5).map(r=>{
  const first=r[0][0],lat=r.reduce((n,p)=>n+p[1],0)/r.length,cos=Math.max(.01,Math.cos(lat*Math.PI/180));
  return r.slice(0,-1).map(([lon,y])=>[(((lon-first+540)%360)-180)*cos,-y]);
 }).sort((a,b)=>area(b)-area(a));
 if(!projected.length||area(projected[0])<1e-12||area(projected[0])<.9*projected.reduce((n,p)=>n+area(p),0))return null;
 const p=projected[0],xs=p.map(x=>x[0]),ys=p.map(x=>x[1]),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 const scale=Math.max(maxX-minX,maxY-minY);if(!Number.isFinite(scale)||scale<=0)return null;
 let ring=p.map(([x,y])=>[(x-(minX+maxX)/2)/scale,(y-(minY+maxY)/2)/scale]).filter((a,i,arr)=>i===0||dist(a,arr[i-1])>1e-8);
 if(dist(ring[0],ring.at(-1))<1e-8)ring.pop();
 const original=ring;
 // Preserve extrema while reducing huge inputs to a bounded coarse ring.
 if(ring.length>512){const keep=new Set([0,...[0,1].flatMap(k=>[ring.reduce((a,b,i)=>b[k]<ring[a][k]?i:a,0),ring.reduce((a,b,i)=>b[k]>ring[a][k]?i:a,0)])]);for(let i=0;i<507;i++)keep.add(Math.floor(i*ring.length/507));ring=[...keep].sort((a,b)=>a-b).map(i=>ring[i]);}
 const candidates=[];
 while(ring.length>=4){
  if(ring.length<=9&&simple(ring)){
   const error=original.reduce((max,p)=>Math.max(max,Math.min(...ring.map((a,i)=>segmentDistance(p,a,ring[(i+1)%ring.length])))),0);
   candidates.push({points:ring.map(([x,y])=>[Math.round(x*10000)/10000,Math.round(y*10000)/10000]),error});
  }
  if(ring.length===4)break;
  let index=0,min=Infinity;for(let i=0;i<ring.length;i++){const a=ring[(i+ring.length-1)%ring.length],b=ring[i],c=ring[(i+1)%ring.length],loss=Math.abs(cross(a,b,c));if(loss<min){min=loss;index=i;}}
  ring=ring.filter((_,i)=>i!==index);
 }
 const chosen=candidates.filter(c=>c.error<=.065).sort((a,b)=>a.points.length-b.points.length)[0]||candidates.sort((a,b)=>a.error-b.error)[0];
 return chosen&&chosen.error<=.18&&simple(chosen.points)?chosen.points:null;
}
export function outlinePoints(points,orientation='North-Up',cx=600,cy=198,size=190){
 if(!Array.isArray(points)||points.length<4||points.length>9||!points.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<=.501)))return null;
 const sign=orientation==='South-Up'?-1:1;
 return points.map(([x,y])=>[cx+sign*x*size,cy+sign*y*size].join(',')).join(' ');
}
