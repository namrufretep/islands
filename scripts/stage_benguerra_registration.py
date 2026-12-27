"""Integrate the single geographic revision, preserving every other approved byte."""
import argparse,hashlib,gzip,json,re,shutil
from pathlib import Path
from PIL import Image
p=argparse.ArgumentParser();p.add_argument('artifact',type=Path);p.add_argument('snapshot',type=Path);p.add_argument('--before',action='store_true');p.add_argument('--after',action='store_true');a=p.parse_args()
def read(p):return json.loads(Path(p).read_text())
def write(p,x):Path(p).write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
review=Path('data/collections/next-000505-000529/review')
app=Path('src/main.js');s=app.read_text()
v={k:json.loads(re.search('const '+k+'=(.*?);',s).group(1)) for k in ['previewEditions','islandFacts']}
def current():
 return {e['id']:[e,sha(Path('public'+e['image'])),sha(Path('public'+e['image']).with_suffix('.json')),sha(Path('public/nft')/(e['id']+'.json'))] for e in v['previewEditions'] if not e['id'].startswith('000520-')}
if a.before:write(a.snapshot,current());exit()
if a.after:
 assert len(current())==1056 and current()==read(a.snapshot),'An unaffected edition changed'
 print('All 1,056 unaffected artwork PNGs, draft metadata, and NFT metadata byte-identical.');exit()
approval=read(review/'approval.json');configs=read(review/'geography-validation.json')
assert len(approval['editions'])==50 and len(v['previewEditions'])==1058
old=next(c for c in configs if c['id']=='000520')
src=a.artifact/'benguerra-revision-source';c=read(src/'geography-validation.json')[0]
assert c['id']=='000520' and c['source_id']==old['source_id'] and c['reference']==old['reference']
assert 20<=c['area_km2']<=27 and c['coastline_revision']['intersection_over_union']>=.65
assert c['coastline_revision']['previous_gshhg_sha256']==old['physical_coastline_sha256']
assert c['palettes']==old['palettes'] and c['lighting_design']==old['lighting_design'] and c['world_mineral_v2']==old['world_mineral_v2']
prefix='000520-benguerraisland';coast=review/(prefix+'-coastline.geojson')
assert sha(coast)==old['physical_coastline_sha256']
shutil.copy2(coast,review/(prefix+'-coastline.original.json'))
assert sha(src/(prefix+'-coastline.geojson'))==c['physical_coastline_sha256']
assert hashlib.sha256(gzip.decompress((src/c['coastline_capture']).read_bytes())).hexdigest()==c['coastline_capture_sha256']
for f in [prefix+'-coastline.geojson',c['coastline_capture'],'terrain-validation.json','Benguerra_000520_Revised.jpg']:shutil.copy2(src/f,review/f)
newdir='bouvet-mineral-world-chromatic-20261227-v3-benguerra';out=Path('public/drafts/000520')/newdir;out.mkdir(parents=True,exist_ok=False)
previous=[dict(e) for e in approval['editions'] if e['id'].startswith('000520-')]
for e in approval['editions']:
 if not e['id'].startswith('000520-'):continue
 d=e['id'][-1];f=a.artifact/out/(e['id']+'-draft.png');m=read(f.with_suffix('.json'))
 assert sha(f)==m['artwork_sha256'] and sha(f)!=e['sha256'] and c['previous_artwork_sha256'][d]==e['sha256']
 assert m['physical_coastline_sha256']==c['physical_coastline_sha256'] and m['land_coverage_fraction']>=.995 and m['orientation_degrees']==(0 if d=='N' else 180)
 assert m['palette']==c['palettes'][d][0] and m['background']==c['palettes'][d][1]
 with Image.open(f) as im:assert im.size==(2048,2048) and all(abs(x-300)<.1 for x in im.info['dpi'])
 shutil.copy2(f,out/f.name);shutil.copy2(f.with_suffix('.json'),out/f.with_suffix('.json').name)
 image='/'+str((out/f.name).relative_to('public'))
 entry=next(x for x in v['previewEditions'] if x['id']==e['id']);entry['image']=image
 e.update(image=image,sha256=sha(f),metadata_sha256=sha(f.with_suffix('.json')))
configs=[c if x['id']=='000520' else x for x in configs];write(review/'geography-validation.json',configs)
write(review/(prefix+'.json'),c)
v['islandFacts'][c['name']]['area']=round(c['area_km2'],6)
for k,val in v.items():s=re.sub('const '+k+'=.*?;',lambda m:'const '+k+'='+json.dumps(val,ensure_ascii=False,separators=(',',':'))+';',s,count=1)
app.write_text(s)
idx=Path('public/data/island-index-review.json');ir=read(idx)
ir['curated'][c['name']]={'areaKm2':c['area_km2'],'areaSource':c['area_source']+'; '+c['area_validation_note']}
idx.write_text(json.dumps(ir,ensure_ascii=False,separators=(',',':'))+'\n')
# Verify the archived OSM geometry for every Austrian water-island identity exactly matches the lake relation's inner boundary.
checks=[
 ('000510',373291,[1167932133,1167932127,1167932128,47208121,1167932132,1167932136],'https://www.kaernten.at/seen/faaker-see/','Tourism authority reports 8.4 ha; map-derived area is approximate.'),
 ('000511',1751615,[129872587],'https://www.oberoesterreich.at/oesterreich-poi/detail/401177/schloss-litzlberg.html','Regional tourism confirms island in the Attersee.'),
 ('000512',301560,[43050912],'https://commons.wikimedia.org/wiki/File:Kapuzinerinsel_im_W%C3%B6rthersee.JPG','Photo coordinates confirm identity. Published 1.2 ha vs mapped ~0.75 ha; retain explicitly approximate water-boundary area, not cadastral area.')]
audit=[]
for ident,rel_id,ways,url,note in checks:
 cc=next(x for x in configs if x['id']==ident)
 coords=set(map(tuple,read(review/(ident+'-'+cc['slug']+'-coastline.geojson'))['coordinates'][0]))
 raw=gzip.decompress((review/cc['coastline_capture']).read_bytes());assert hashlib.sha256(raw).hexdigest()==cc['coastline_capture_sha256']
 rel=next(e for e in json.loads(raw)['elements'] if e['type']=='relation' and e['id']==rel_id)
 members=[m for m in rel['members'] if m.get('role')=='inner' and m['ref'] in ways]
 assert {m['ref'] for m in members}==set(ways)
 points={(q['lon'],q['lat']) for m in members for q in m['geometry']}
 assert points==coords,(ident,len(points),len(coords))
 audit.append({'id':ident,'identity':'confirmed','lake_relation':rel_id,'inner_ways':ways,'source_polygon_exact_vertex_match':True,'identity_evidence':url,'note':note})
audit.append({'id':'000520','identity':'confirmed','shoreline':'revised using closed OSM coastline','source_area_km2':c['area_km2'],'note':c['area_validation_note'],'review_comparison':'Benguerra_000520_Revised.jpg'})
write(review/'geographic-review.json',audit)
approval['geographic_review_required']=[]
approval['geographic_review']='geographic-review.json'
approval['revision']={'id':'000520','source_run':52146825545,'source_artifact_id':17990438286,'source_artifact_sha256':'1e7177ad38f534dd9420cd37a33ff6a611dd366b175b86c7957eb3c59890d8ed','previous_editions':previous,'scope':'Benguerra coastline correction approved; all other 48 new artworks unchanged; published area estimates remain explicitly approximate.'}
write(review/'approval.json',approval)
print('Corrected only Benguerra preview and verified three Austrian island identities.')
