// A South-Up map is a 180° rotation, not a north/south mirror.
// Web Mercator is symmetric about the origin. Transform display coordinates,
// reverse wrapped tile addresses, and rotate the raster within each tile.
export const MERCATOR_LIMIT=85.0511287798;
export function normalizeLongitude(lon){return ((lon+180)%360+360)%360-180}
export function displayPoint(lat,lon,southUp=false){return southUp?[-lat,-lon]:[lat,lon]}
export function tileAddress({x,y,z},southUp=false){
 const count=2**z,wrapped=((x%count)+count)%count;
 return {x:southUp?count-1-wrapped:wrapped,y:southUp?count-1-y:y,z};
}
export function worldCopies(lat,lon,southUp=false){
 const [y,x]=displayPoint(lat,normalizeLongitude(lon),southUp);
 return [-2,-1,0,1,2].map(copy=>[y,x+copy*360]);
}
export function minimumAtlasZoom(width,height,worldSize=256){
 return Math.max(1,Math.ceil(Math.log2(Math.max(width,height)/worldSize)*4)/4);
}
export function orientationLabel(southUp){return southUp?'South-Up':'North-Up'}
