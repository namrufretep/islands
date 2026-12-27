"""Revise only unregistered Benguerra #000520 using captured physical OSM shoreline."""
import json, hashlib, gzip, shutil, subprocess, sys, time, urllib.parse, urllib.request
from pathlib import Path
from shapely.geometry import LineString, Point, shape, mapping, GeometryCollection
from shapely.ops import unary_union, polygonize
from pyproj import Geod
from PIL import Image, ImageDraw, ImageFont
def read(p):return json.loads(Path(p).read_text())
def write(p,x):Path(p).write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
review=Path('data/collections/next-000505-000529/review')
approved=read(review/'approval.json');configs=read(review/'geography-validation.json')
c=next(x for x in configs if x['id']=='000520')
prefix='000520-benguerraisland';old=review/(prefix+'-coastline.geojson')
assert sha(old)==c['physical_coastline_sha256']
old_shape=shape(read(old))
geod=Geod(ellps='WGS84')
def km2(g):return abs(geod.geometry_area_perimeter(g)[0])/1e6
assert abs(km2(old_shape)-c['area_km2'])<.01
# Fetch the complete real coastline ways in a box that fully encloses the island;
# polygonize joined OSM linework. Never close gaps with fabricated straight lines.
query='[out:json][timeout:90];way["natural"="coastline"](-21.99,35.35,-21.78,35.56);out geom;'
errors=[]
for url in ['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter','https://overpass.private.coffee/api/interpreter']:
 try:
  req=urllib.request.Request(url,data=urllib.parse.urlencode({'data':query}).encode(),headers={'User-Agent':'ISLANDS geographic shoreline review/1.0','Accept':'application/json'})
  with urllib.request.urlopen(req,timeout=110) as f:raw=f.read()
  osm=json.loads(raw);lines=[]
  for e in osm['elements']:
   if e.get('type')=='way' and e.get('tags',{}).get('natural')=='coastline' and len(e.get('geometry',[]))>=2:
    lines.append(LineString([(p['lon'],p['lat']) for p in e['geometry']]))
  assert lines
  polys=list(polygonize(unary_union(lines)))
  matches=[g for g in polys if g.is_valid and g.covers(Point(*c['reference']))]
  assert len(matches)==1,('matched polygons',len(matches))
  g=matches[0];area=km2(g)
  intersection=km2(g.intersection(old_shape));overlap=intersection/km2(g.union(old_shape))
  assert 20<=area<=33 and overlap>=.65,(area,overlap)
  # A separate 2025 field study reports 25 km². Do not equate competing
  # general-area publications with the measured shoreline.
  assert abs(area-25)<abs(c['area_km2']-25)+.5,(area,c['area_km2'])
  source_url=url;break
 except Exception as e:
  errors.append((url,str(e)));print('Coastline source retry:',url,repr(e),flush=True)
else:raise RuntimeError('No verified closed coastline from Overpass: '+repr(errors))
print('Old shoreline km²',km2(old_shape),'OSM shoreline km²',area,'intersection/union',overlap,'OSM date',osm.get('osm3s',{}).get('timestamp_osm_base'),flush=True)
source=Path('benguerra-revision-source'); source.mkdir(exist_ok=True)
candidate=source/(prefix+'-coastline.geojson')
candidate.write_text(json.dumps(mapping(g),separators=(',',':'))+'\n')
capture=source/'000520-osm-coastline.json.gz'
capture.write_bytes(gzip.compress(raw,mtime=0))
shutil.copy2(review/(prefix+'-water.geojson'),source/(prefix+'-water.geojson'))
old_hash=c['physical_coastline_sha256']
old_area=c['area_km2']
c.update(area_km2=area,area_source='OpenStreetMap physical coastline; WGS84 geodesic polygon area, approximate',coastline_source='https://www.openstreetmap.org/',coastline_feature_type='OpenStreetMap natural=coastline closed polygon',coastline_points=len(g.exterior.coords),physical_coastline_sha256=sha(candidate),coastline_capture=capture.name,coastline_capture_sha256=hashlib.sha256(raw).hexdigest(),coastline_capture_endpoint=source_url,coastline_capture_timestamp=osm.get('osm3s',{}).get('timestamp_osm_base'),coastline_capture_query=query,area_validation_sources=['https://www.openstreetmap.org/','https://www.tandfonline.com/doi/pdf/10.2989/00306525.2025.2547005','https://science.nasa.gov/earth/earth-observatory/bazaruto-archipelago-national-park-154448/','https://bcssmz.org/wp-content/uploads/2025/03/Marine-debris-yearly-report_202425.pdf'],area_validation_note='OSM measured physical shoreline '+f'{area:.4f}'+' km². Independent 2025 bird survey reports 25 km²; BCSS reports 55 km². NASA documents 2–4 m tides and dynamic sandflats. Different reported areas are not reconciled; the artwork follows the captured mapped physical land polygon only.',coastline_revision={'previous_gshhg_sha256':old_hash,'previous_gshhg_km2':old_area,'new_osm_km2':area,'intersection_over_union':overlap,'rationale':'Current closed OSM coastline; independently compared to 2025 field-study area and NASA 2024 imagery. No invented coastal segments.'})
# Preserve all approved colours and lighting. Keep original approved artwork hashes.
old_editions={e['id'][-1]:e for e in approved['editions'] if e['id'].startswith('000520-')}
c['previous_artwork_sha256']={d:e['sha256'] for d,e in old_editions.items()}
write(source/'geography-validation.json',[c])
renderer='data/collections/alphabet-000257-000308/rendering/render_world_mineral_v2.py'
newdir='bouvet-mineral-world-chromatic-20261227-v3-benguerra'
subprocess.run([sys.executable,renderer,'--source',str(source),'--cache','terrain-cache','--edition-dir',newdir,'--style','bouvet-original','--variable-lighting','--smooth-coast'],check=True)
out=Path('public/drafts/000520')/newdir
for d in 'NS':
 f=out/f'000520-{d}-draft.png';m=read(f.with_suffix('.json'))
 with Image.open(f) as im:assert im.size==(2048,2048) and all(abs(x-300)<.1 for x in im.info['dpi'])
 assert sha(f)==m['artwork_sha256'] and sha(f)!=old_editions[d]['sha256']
 assert m['palette']==c['palettes'][d][0] and m['background']==c['palettes'][d][1]
 assert m['land_coverage_fraction']>=.995 and m['coastal_rim_width_px']==3.4 and m['physical_coastline_sha256']==sha(candidate)
 m['attribution']='© OpenStreetMap contributors, ODbL; GeoNames CC BY 4.0; Mapzen elevation tiles; GSHHG legacy shoreline comparison.'
 m['geography_note']='Measured closed OpenStreetMap physical coastline, land area approximate; inland waters are mapped selections, not exhaustive. Tidal sandflats vary. Relief is artistic.'
 write(f.with_suffix('.json'),m)
# Produce a before/after review board from actual pixels.
W=940;tile=440;sheet=Image.new('RGB',(W,1010),'#e9e5db');draw=ImageDraw.Draw(sheet)
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',24)
small=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',18)
draw.text((18,12),'ISLANDS #000520 · BENGUERRA COASTLINE REVISION',font=font,fill='#14332d')
draw.text((18,46),f'GSHHG {old_area:.2f} km² → mapped OSM coastline {area:.2f} km²',font=small,fill='#14332d')
for j,d in enumerate('NS'):
 for k,f in enumerate((Path('public'+old_editions[d]['image']),out/f'000520-{d}-draft.png')):
  with Image.open(f) as im:sheet.paste(im.convert('RGB').resize((tile,tile),Image.Resampling.LANCZOS),(20+k*460,78+j*466))
  draw.text((20+k*460,78+j*466+tile+3),('Previous ' if k==0 else 'Revised ')+('North-Up' if d=='N' else 'South-Up'),font=small,fill='#14332d')
sheet.save(source/'Benguerra_000520_Revised.jpg',quality=94)
print('Two revised artwork files ready; all other approved artworks untouched.')
