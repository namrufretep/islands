// Independent sources: a failed profile import must not discard usable colors.
export async function collectIslandSignals({profile,pfp},manual={}){
 const [p,c]=await Promise.allSettled([Promise.resolve().then(profile),Promise.resolve().then(pfp)]);
 const data=p.status==='fulfilled'?p.value:null;
 const image=c.status==='fulfilled'?c.value:null;
 const profileOK=typeof data?.bio==='string'&&typeof data?.activity==='string';
 const colors=Array.isArray(image?.palette)&&image.palette.length?image.palette:manual.palette||[];
 return {bio:profileOK&&data.bio.trim()?data.bio:manual.bio||'',activity:profileOK&&data.activity.trim()?data.activity:manual.activity||'',palette:colors,seed:image?.fid||'',profileOK,pfpOK:!!image?.palette?.length};
}
