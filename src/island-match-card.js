import {validAtlasTheme} from './atlas-theme.js';
import {paletteLabels} from './island-match-presentation.js';
import {islandStory,storyThemes,matchShareText} from './island-match-story.js';
export function matchCardUrl(match,origin){
 if(!/^(?:\d{6}-[NS]|geonames:[1-9]\d{0,11})$/.test(match?.id||''))throw Error('Invalid edition');
 const theme=storyThemes.indexOf(match.story?.theme);
 if(theme<0)throw Error('Invalid story theme');
 const url=new URL('/api/island-match-card',origin);url.searchParams.set('id',match.id);url.searchParams.set('theme',String(theme));url.searchParams.set('appearance',validAtlasTheme(match.atlasTheme));url.searchParams.set('v','2');const palette=paletteLabels(match.palette);if(palette.length)url.searchParams.set('colors',palette.join(','));return url.href;
}
export function matchXShareUrl(match,origin){
 const intent=new URL('https://x.com/intent/tweet');intent.searchParams.set('text',matchShareText(match));intent.searchParams.set('url',matchCardUrl(match,origin));return intent.href;
}
export function cardModel(id,theme,catalog){
 if(typeof id!=='string'||!/^\d{6}-[NS]$/.test(id)||!Object.hasOwn(catalog,id)||typeof theme!=='string'||!/^(0|[1-9]\d?)$/.test(theme))return null;
 const key=storyThemes[Number(theme)];if(!key)return null;
 const name=catalog[id],orientation=id.endsWith('-N')?'North-Up':'South-Up';
 return {id,name,orientation,story:islandStory({id,name,orientation,contributions:[{key,weight:1}]})};
}
