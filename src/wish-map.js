export function mapReference(value){
 if(!value)return '';
 if(typeof value!=='string'||value.length>1024)return '';
 try{
  const u=new URL(value);
  if(u.protocol!=='https:'||u.port||u.username||u.password)return '';
  if(u.hostname==='maps.app.goo.gl'&&/^\/[a-zA-Z0-9_-]+\/?$/.test(u.pathname))return u.origin+u.pathname;
  if(!['www.google.com','google.com','www.google.de','maps.google.com'].includes(u.hostname))return '';
  if(!/^\/maps(?:\/|$)/.test(u.pathname)&&!(u.hostname==='maps.google.com'&&u.pathname==='/'&&u.searchParams.has('q')))return '';
  for(const key of [...u.searchParams.keys()])if(!['q','query','api','ll','z','place_id','query_place_id'].includes(key))u.searchParams.delete(key);
  u.hash='';return u.href.length<=1024?u.href:'';
 }catch{return '';}
}
