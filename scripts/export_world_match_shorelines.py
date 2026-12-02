"""Export verified world-index shorelines for the existing JS pictogram reducer.
Only use already published unambiguous GSHHG IDs; withhold multipart IDs.
"""
import argparse,json,collections
from pathlib import Path
import geopandas as gpd
from shapely.geometry import mapping

p=argparse.ArgumentParser()
p.add_argument('--source-dir',type=Path,required=True)
p.add_argument('--output',type=Path,required=True)
a=p.parse_args()
root=Path(__file__).resolve().parents[1]
wanted=collections.defaultdict(list)
review=json.loads((root/'public/data/island-index-review.json').read_text())
excluded=set(review['curatedAliases'])|set(review['duplicateOf'])
for shard in range(32):
    data=json.loads((root/f'public/data/island-details/{shard}.json').read_text())
    for ident,facts in data['records'].items():
        if 'geonames:'+ident not in excluded and facts.get('shorelineId'):
            wanted[facts['shorelineId']].append(ident)
# The enrichment process uses the unsuffixed shoreline ID. Do not select one
# arbitrary part when several geometries share that ID.
with a.output.open('w') as out:
    for level in (1,3):
        frame=gpd.read_file(a.source_dir/'GSHHS_shp/f'/f'GSHHS_f_L{level}.shp',columns=['id'])
        candidates=collections.defaultdict(list)
        for row in frame.itertuples():
            key=f"{level}:{str(row.id).split('-')[0]}"
            if key in wanted:
                candidates[key].append(row.geometry)
        for key,geoms in candidates.items():
            if len(geoms)!=1: continue
            g=geoms[0]
            if g is None or g.is_empty or not g.is_valid or g.geom_type not in ('Polygon','MultiPolygon'): continue
            # A dateline-clipped or continental-size bounding box is ambiguous.
            if g.bounds[2]-g.bounds[0]>=180: continue
            out.write(json.dumps({'ids':wanted[key],'geometry':mapping(g)},separators=(',',':'))+'\n')
        print(f'Level {level}: {len(candidates)} referenced shoreline IDs',flush=True)
