// Finite artistic palette labels; never send raw profile pixels or profile text.
const colors=Object.freeze({
 blue:['#b8deeb','#4484b3'],green:['#c1dba8','#417b62'],
 red:['#e9b3a5','#a74653'],purple:['#d9bce6','#8265a4'],
 orange:['#f5d69b','#c47842'],neutral:['#e4e1d4','#84919a']
});
export function paletteLabels(input){
 return Array.isArray(input)?[...new Set(input.filter(c=>typeof c==='string'&&Object.hasOwn(colors,c)))].slice(0,2):[];
}
export function parsePalette(value){
 if(value===undefined)return [];
 if(typeof value!=='string'||value.length>20)return null;
 const parts=value.split(',');
 return parts.length<=2&&parts.every(c=>Object.hasOwn(colors,c))&&new Set(parts).size===parts.length?parts:null;
}
export function colorStops(input){
 const labels=paletteLabels(input);
 return labels.length?labels.flatMap(c=>colors[c]):['#c5d5c5','#77988e'];
}
const labels={
 'music & composition':'Music & composition','artistic miniature':'Art & design',
 'building & structure':'Building & technology','nature & water':'Nature & landscapes',
 'journeys & exploration':'Travel & exploration',freshwater:'Freshwater',ocean:'Ocean',
 polar:'Polar geography',tropical:'Tropical geography',small:'Small islands',large:'Large islands',
 'symbolic palette':'Profile color inspiration'
};
export function matchedThemes(contributions){
 return [...new Set(contributions.filter(c=>c.weight>0&&Object.hasOwn(labels,c.key)).map(c=>labels[c.key]))];
}
