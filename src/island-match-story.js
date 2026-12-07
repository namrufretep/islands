// Deterministic, handcrafted artistic captions. No AI API or personality inference.
// A theme is chosen only if it actually contributed to this edition's score.
const motifs={
 freshwater:[
  ['The Quiet Current','A small world held by water, an invitation to discover what lies between the shores.'],
  ['Between Two Shores','A pause in the current; a place where the journey can begin again.'],
  ['A Waterborne Reverie','Water draws the boundary, imagination opens the way.']],
 ocean:[
  ['Beyond the Horizon','A coastline becomes a starting point for journeys imagined across the water.'],
  ['The Ocean’s Compass','A fragment of the world, a compass for the imagination.'],
  ['Where the Sea Begins','The shape of a shore becomes an invitation to explore beyond it.']],
 polar:[
  ['The Polar Reverie','At the edge of the geographic world, the map becomes a meditation on distance.'],
  ['A Compass Toward the Poles','A meeting of latitude and imagination, drawn toward the outer circles of the globe.'],
  ['The Far Meridian','A latitude far from the equator, a new direction for the imagination.']],
 tropical:[
  ['The Equatorial Reverie','Between the tropics, a contour invites the imagination to travel.'],
  ['Across the Tropics','A place on the map becomes the beginning of a different horizon.'],
  ['A Latitude of Wonder','The geography of the tropics meets the freedom of an imagined journey.']],
 small:[
  ['A World in Miniature','A small outline holds the possibility of an entire imagined world.'],
  ['The Art of Small Worlds','A reminder that a place need not be vast to inspire a journey.'],
  ['The Intimate Atlas','A compact piece of geography becomes a space for infinite imagination.']],
 large:[
  ['The Expansive Atlas','A vast contour gives the imagination room to wander.'],
  ['The Unfolding Horizon','A large island, a multitude of imagined routes across a single outline.'],
  ['A World Within a World','The scale of the geography invites a journey beyond the familiar.']],
 'Ocean & exploration':[
  ['The Wandering Compass','Ocean-inspired tones suggest journeys beyond the edges of the familiar.'],
  ['A Sea of Possibilities','A mineral palette becomes a point of departure for imagined voyages.']],
 'Art & design':[
  ['The Mineral Poet','Color and form meet like notes in an unfinished composition.'],
  ['The Cartographer of Color','A geographic outline becomes a canvas for the imagination.'],
  ['The Silent Composer','A play of colors and contours becomes a wordless composition.']],
 'Nature & landscapes':[
  ['The Green Reverie','Natural mineral tones turn an island outline into a quiet study in form.'],
  ['The Living Palette','A meeting of earthy colors and geography invites a closer look.']],
 'Technology & building':[
  ['The Architect of Horizons','Metallic and deep mineral tones transform a geographic outline into an exploration of form.'],
  ['The Mineral Blueprint','A meeting of structure, color and the possibilities of a single contour.']],
 'Sun & warmth':[
  ['The Amber Horizon','Warm mineral tones lend the island outline the glow of an imagined journey.'],
  ['A Study in Sunlight','Gold and earth-inspired tones become a visual invitation to explore.']],
 palette:[
  ['The Chromatic Echo','A shared family of colors links your profile image and this artwork.'],
  ['A Palette in Common','The island’s recorded colors offer a visual echo of your profile picture.'],
  ['The Color Compass','A connection through color, leading from your profile palette to a new island.']],
 discovery:[['The Unwritten Map','A new name on the map, a starting point for an imagined journey.'],['A Place to Begin','A fragment of the world waiting to be discovered.']],
 'music & composition':[['An Island in Counterpoint','A compact geography becomes an imagined motif, a small world with room for an entire composition.'],['A Geography of Resonance','An island becomes a miniature score: a boundary for an unbounded imagination.']],
 'artistic miniature':[['The Artist’s Atlas','A compact outline becomes an imagined canvas for a creative world.'],['The Art of Small Worlds','An island as a miniature: one outline, countless possible interpretations.']],
 'building & structure':[['The Architect’s Atlas','An expansive island becomes a metaphor for building, structure and possibility.']],
 'nature & water':[['The Living Atlas','Water and geography offer a starting point for an imagined landscape.']],
 'journeys & exploration':[['The Open Horizon','A coastal setting becomes an invitation to imagine a new journey.']],
 'symbolic palette':[['The Color Compass','Your profile colors inspire an imagined palette for this geography, not a claim about its actual colors.']]
};
function stableIndex(value,count){let h=2166136261;for(const c of value){h=Math.imul(h^c.codePointAt(0),16777619);}return (h>>>0)%count;}
export const storyThemes=Object.freeze(Object.keys(motifs));
export function islandStory({id,name,orientation,contributions=[]}){
 const choices=contributions.filter(c=>Object.hasOwn(motifs,c.key)&&Number.isFinite(c.weight)&&c.weight>0).sort((a,b)=>b.weight-a.weight||a.key.localeCompare(b.key));
 if(!choices.length)return null;
 const strongest=choices[0].key;
 const variants=motifs[strongest];
 const [title,line]=variants[stableIndex(id+'|'+strongest,variants.length)];
 return {title,poem:name+' — '+line,theme:strongest,edition:orientation};
}
export function matchShareText(match){
 return 'I found my island! 🏝️ '+match.name+' · '+match.orientation+(match.story?'\n'+match.story.title:'')+'\nWhich island are you?';
}
