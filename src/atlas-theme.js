export const themeStorageKey='islands.appearance.v1';
export const atlasThemes=Object.freeze([
 {id:'signal-red',label:'Signal Red',color:'#fa1b0b'},
 {id:'golden-sand',label:'Golden Sand',color:'#e4b84e'},
 {id:'ocean-blue',label:'Ocean Blue',color:'#85c9d8'},
 {id:'sage-green',label:'Sage Green',color:'#a7c993'},
 {id:'lavender-stone',label:'Lavender Stone',color:'#c6b5df'}
].map(Object.freeze));
export function validAtlasTheme(value){return atlasThemes.some(t=>t.id===value)?value:atlasThemes[0].id;}
export function readAtlasTheme(storage){try{return validAtlasTheme(storage?.getItem(themeStorageKey));}catch{return atlasThemes[0].id;}}
export function saveAtlasTheme(storage,value){const id=validAtlasTheme(value);try{storage?.setItem(themeStorageKey,id);}catch{}return id;}
export function mountAtlasThemePicker(container,{doc=document,getStorage=()=>window.localStorage}={}){
 let storage;try{storage=getStorage();}catch{}
 const buttons=atlasThemes.map(theme=>{
  const button=doc.createElement('button');button.type='button';button.className='atlas-theme-swatch';
  button.style.setProperty('--swatch',theme.color);button.title=theme.label;button.setAttribute('aria-label',theme.label);
  button.addEventListener('click',()=>apply(saveAtlasTheme(storage,theme.id)));
  container.append(button);return button;
 });
 function apply(id){
  const selected=atlasThemes.find(t=>t.id===validAtlasTheme(id));
  doc.documentElement.dataset.atlasTheme=selected.id;
  buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(atlasThemes[i].id===selected.id)));
  let meta=doc.querySelector('meta[name="theme-color"]');
  if(!meta){meta=doc.createElement('meta');meta.name='theme-color';doc.head.append(meta);}
  meta.content=selected.color;
 }
 apply(readAtlasTheme(storage));
}
