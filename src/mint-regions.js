// Expedition pools are a single, exclusive operational grouping, not a replacement for geographic NFT traits.
// Continental/coastal islands use their geographic continent; remote oceanic islands and polar islands use explicit exceptions.
// Keep labels stable: their exact UTF-8 bytes are hashed for the collection's on-chain pools.
export const MINT_REGIONS=Object.freeze(["Europe","Africa","Asia","North America","South America","Oceania","Arctic","Antarctica","North Atlantic","South Atlantic","Indian Ocean","Pacific Ocean"]);
const countries={
  "Europe": "Norway|Italy|Iceland|Germany|Isle of Man|Portugal|France|Spain|Greece|Ireland / United Kingdom|United Kingdom|Sweden|Ukraine|Estonia|Croatia|Guernsey|Denmark|Netherlands|Jersey|Ireland|Malta|Åland (Finland)|Finland|Switzerland|Austria",
  "Africa": "Madagascar|Tanzania|Democratic Republic of the Congo|Malawi|Equatorial Guinea|São Tomé and Príncipe|Guinea-Bissau|Mozambique|Comoros|Kenya|Uganda|Tunisia|South Africa",
  "Asia": "Yemen|Indonesia|Japan|Taiwan|Sri Lanka|Cyprus|Indonesia / Malaysia / Brunei|Philippines|Laos|Türkiye|South Korea|Thailand|Iran|India|China|Malaysia|Cambodia|Vietnam",
  "North America": "United States|Jamaica|Canada|Cuba|Haiti / Dominican Republic|Trinidad and Tobago|Nicaragua|France · Guadeloupe|Grenada|Saint Vincent and the Grenadines|Dominica|Montserrat|Puerto Rico|British Virgin Islands|Honduras|Mexico|Panama|Martinique|Curaçao|Bahamas|Cayman Islands|Guadeloupe|Saint Kitts and Nevis",
  "South America": "Argentina / Chile|Chile|Brazil|Ecuador|Colombia|Venezuela",
  "Oceania": "France · New Caledonia|Australia|New Zealand|Fiji|Cook Islands|Niue|Vanuatu|French Polynesia|New Caledonia|Micronesia|Wallis and Futuna|Samoa|Indonesia / Papua New Guinea|Palau|Papua New Guinea|Northern Mariana Islands|Solomon Islands",
  "Arctic": "Kingdom of Denmark|Greenland|Svalbard and Jan Mayen",
  "Antarctica": "Antarctica",
  "North Atlantic": "Cabo Verde",
  "South Atlantic": "Saint Helena, Ascension and Tristan da Cunha",
  "Indian Ocean": "Mauritius|Seychelles|French Southern Territories|Heard Island and McDonald Islands",
  "Pacific Ocean": ""
};
const countryRegion=new Map(Object.entries(countries).flatMap(([region,list])=>list?list.split('|').map(country=>[country,region]):[]));
export function mintRegionFor({country,region,ocean,island}){
 if(island==='Peter I Island'||country==='Antarctica')return 'Antarctica';
 if(island==='Bouvetøya')return 'South Atlantic';
 if(ocean==='Arctic Ocean'||island==='Jan Mayen'||['Kingdom of Denmark','Greenland','Svalbard and Jan Mayen'].includes(country))return 'Arctic';
 if(country==='Portugal'&&/Azores|Madeira/.test(region))return 'North Atlantic';
 if(country==='Spain'&&region==='Canary Islands')return 'North Atlantic';
 if(island==='Réunion'||island==='Marion Island'||island==='Socotra')return 'Indian Ocean';
 if(country==='United States'&&/Hawaii|Hawaiian Islands/.test(region)||country==='Chile'&&['Rapa Nui','Robinson Crusoe'].includes(island)||country==='Ecuador'&&/Galápagos/.test(region)||island==='Lord Howe Island')return 'Pacific Ocean';
 if(country==='Russia'){
  if(['Lake Ladoga','Saint Petersburg'].includes(region))return 'Europe';
  if(['Lake Baikal','Chukotka','Sakhalin Oblast','Commander Islands'].includes(region))return 'Asia';
  throw Error('Review Russian island geography: '+island);
 }
 const result=countryRegion.get(country);
 if(!result)throw Error('Missing reviewed expedition region: '+island+' / '+country);
 return result;
}
