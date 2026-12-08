// Small, original monospaced vector alphabet. No runtime fonts or fontconfig.
const glyphs={
 A:'M0 7L2.5 0 5 7M1 4.5H4',B:'M0 0H3.5L5 1V2.5L3.5 3.5H0M3.5 3.5L5 4.5V6L3.5 7H0V0',C:'M5 0H1L0 1V6L1 7H5',D:'M0 0H3L5 2V5L3 7H0Z',E:'M5 0H0V7H5M0 3.5H4',F:'M5 0H0V7M0 3.5H4',G:'M5 0H1L0 1V6L1 7H5V3.5H3',H:'M0 0V7M5 0V7M0 3.5H5',I:'M0 0H5M2.5 0V7M0 7H5',J:'M1 0H5V6L4 7H1L0 6',K:'M0 0V7M5 0L0 4 5 7',L:'M0 0V7H5',M:'M0 7V0L2.5 4 5 0V7',N:'M0 7V0L5 7V0',O:'M1 0H4L5 1V6L4 7H1L0 6V1Z',P:'M0 7V0H4L5 1V3L4 4H0',Q:'M1 0H4L5 1V6L4 7H1L0 6V1ZM3 5L5.5 7.5',R:'M0 7V0H4L5 1V3L4 4H0M2.5 4L5 7',S:'M5 0H1L0 1V2.5L1 3.5H4L5 4.5V6L4 7H0',T:'M0 0H5M2.5 0V7',U:'M0 0V6L1 7H4L5 6V0',V:'M0 0L2.5 7 5 0',W:'M0 0L1 7 2.5 3.5 4 7 5 0',X:'M0 0L5 7M5 0L0 7',Y:'M0 0L2.5 3.5 5 0M2.5 3.5V7',Z:'M0 0H5L0 7H5',
 '0':'M1 0H4L5 1V6L4 7H1L0 6V1ZM1 5.5L4 1.5','1':'M1 2L2.5 0V7M0 7H5','2':'M0 1L1 0H4L5 1V2L0 7H5','3':'M0 0H4L5 1V2.5L3.5 3.5H1.5M3.5 3.5L5 4.5V6L4 7H0','4':'M4 7V0L0 4.5H5','5':'M5 0H0V3.5H4L5 4.5V6L4 7H0','6':'M5 0H1L0 1V6L1 7H4L5 6V4.5L4 3.5H0','7':'M0 0H5L1 7','8':'M1 0H4L5 1V2.5L4 3.5H1L0 2.5V1ZM1 3.5H4L5 4.5V6L4 7H1L0 6V4.5Z','9':'M5 3.5H1L0 2.5V1L1 0H4L5 1V6L4 7H0',
 '-':'M0 3.5H5','/':'M0 7L5 0','.':'M2.5 6.8V7',':':'M2.5 2V2.2M2.5 5V5.2','·':'M2.5 3.4V3.6','!':'M2.5 0V5M2.5 6.8V7','?':'M0 1L1 0H4L5 1V2L2.5 4V5M2.5 6.8V7','#':'M1.5 0L.5 7M4.5 0L3.5 7M0 2H5M0 5H5','&':'M4.5 7L0 2V1L1 0H3L4 1V2L0 5V6L1 7H3L5 4','(':'M4 0L1 2V5L4 7',')':'M1 0L4 2V5L1 7',"'":'M2.5 0V2',',':'M3 6L2 8','+':'M0 3.5H5M2.5 1V6','_':'M0 7H5',' ':''
};
const transliterate=s=>String(s).toUpperCase().replace(/Ø/g,'O').replace(/Æ/g,'AE').replace(/Œ/g,'OE').replace(/Ł/g,'L').replace(/Ð/g,'D').replace(/Þ/g,'TH').replace(/’/g,"'").replace(/[–—]/g,'-').normalize('NFD').replace(/\p{M}/gu,'');
export function vectorText(value,x,y,height,maxWidth,color){
 const letters=Array.from(transliterate(value));if(!letters.length)return '';
 const scale=Math.min(height/7,maxWidth/(letters.length*7-1)),width=(letters.length*7-2)*scale;
 const paths=letters.map((c,i)=>{const d=glyphs[c]??glyphs['?'];return d?'<path transform="translate('+i*7+' 0)" d="'+d+'"/>':'';}).join('');
 return '<g aria-label="" transform="translate('+(x-width/2)+' '+(y-height/2)+') scale('+scale+')" fill="none" stroke="'+color+'" stroke-width=".76" stroke-linecap="square" stroke-linejoin="round">'+paths+'</g>';
}
