"""Stage the exact creator-approved World Minerals II artifact as previews only."""
from pathlib import Path
from PIL import Image
import argparse, gzip, hashlib, json, re, shutil
p=argparse.ArgumentParser()
p.add_argument('archive',type=Path)
p.add_argument('--check-baseline',type=Path)
p.add_argument('--snapshot',type=Path)
args=p.parse_args()
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def read(p): return json.loads(p.read_text())
def write(p,v): p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
app=Path('src/main.js')
keys=['previewEditions','registry','draftIds','draftTraits','islandFacts','curatedGeoNamesIds']
s=app.read_text()
v={key:json.loads(re.search('const '+key+'=(.*?);',s).group(1)) for key in keys}
oldids={f'{i:06d}-{d}' for i in range(1,505) for d in ('N','S')}
def snap():
    entries=[e for e in v['previewEditions'] if e['id'] in oldids]
    assert len(entries)==1008
    return {'editions':entries,'metadata':{e['id']:sha(Path('public/nft')/(e['id']+'.json')) for e in entries},'artwork':{e['id']:sha(Path('public'+e['image'])) for e in entries}}
if args.snapshot:
    write(args.snapshot,snap());exit()
if args.check_baseline:
    assert snap()==read(args.check_baseline),'Existing artwork or NFT metadata changed'
    assert len(v['registry'])==529 and len(v['previewEditions'])==1058
    assert {e['id'] for e in v['previewEditions']}=={f'{i:06d}-{d}' for i in range(1,530) for d in ('N','S')}
    assert read(Path('public/nft/manifest.json'))['release_status']=='not_released'
    print('All 1,008 existing artwork and NFT metadata hashes unchanged; 50 new previews.')
    exit()
assert len(v['previewEditions'])==1008 and len(v['registry'])==504
def unique(name):
    files=list(args.archive.rglob(name))
    assert len(files)==1,(name,len(files))
    return files[0]
src=unique('verified-review.json')
configs=read(src)
assert [c['id'] for c in configs]==[f'{i:06d}' for i in range(505,530)]
assert len({c['name'] for c in configs})==25
assert len({c['palettes'][d][1] for c in configs for d in ('N','S')})==50
dest=Path('data/collections/next-000505-000529/review')
dest.mkdir(parents=True,exist_ok=False)
edition_dir='bouvet-mineral-world-chromatic-20261227-v2'
review_path=Path('public/data/island-index-review.json');review=read(review_path)
index_ids={x['sourceId'] for x in read(Path('public/data/world-islands.json'))}
hashes=set()
approved=[]
for c in configs:
    ident,name=c['id'],c['name']
    assert name not in v['draftIds'] and ident not in v['draftIds'].values()
    assert c['reference_checked'] is True and c['political_boundaries'] is False
    assert c['area_km2']>0
    prefix=ident+'-'+c['slug']
    coast=unique(prefix+'-coastline.geojson')
    assert sha(coast)==c['physical_coastline_sha256'],ident
    water=unique(prefix+'-water.geojson')
    for f in (coast,water):shutil.copy2(f,dest/f.name)
    # Copy the exact acquisition record and island config if included.
    for pattern in (prefix+'.json',ident+'-*.json.gz',ident+'-artistic-coastline.geojson',prefix+'-artistic-coastline.geojson'):
        for f in args.archive.rglob(pattern):
            target=dest/f.name
            if target.exists():assert sha(target)==sha(f)
            else:shutil.copy2(f,target)
    if c.get('coastline_capture'):
        cap=dest/c['coastline_capture'];assert cap.exists() and hashlib.sha256(gzip.decompress(cap.read_bytes())).hexdigest()==c['coastline_capture_sha256']
    out=Path('public/drafts')/ident/edition_dir;out.mkdir(parents=True,exist_ok=False)
    for d,orientation in [('N','North-Up'),('S','South-Up')]:
        f=unique(ident+'-'+d+'-draft.png'); mp=f.with_suffix('.json'); m=read(mp)
        h=sha(f)
        assert h==m['artwork_sha256'] and h not in hashes and h!=c['previous_artwork_sha256'][d],(ident,d)
        hashes.add(h)
        with Image.open(f) as im:
            assert im.size==(2048,2048) and all(abs(x-300)<.1 for x in im.info['dpi'])
            im.verify()
        assert m['id']==ident and m['name']==name and m['edition']==d
        assert m['orientation_degrees']==(0 if d=='N' else 180)
        assert m['land_coverage_fraction']>=.995 and m['political_boundaries'] is False
        assert m['coastal_rim_width_px']==3.4 and m['smooth_coast'] is True
        assert m['palette']==c['palettes'][d][0] and m['background']==c['palettes'][d][1]
        assert abs(m['area_km2']-c['area_km2'])<max(.000001,c['area_km2']*.000001)
        for file in (f,mp):shutil.copy2(file,out/file.name)
        image='/'+str((out/f.name).relative_to('public'))
        v['previewEditions'].append(dict(id=ident+'-'+d,islandId=ident,name=name,orientation=orientation,mood=m['color_mood'],image=image,status='Preview',collection=c['collection']))
        approved.append(dict(id=ident+'-'+d,image=image,sha256=h,metadata_sha256=sha(mp)))
    lon,lat=c['reference']
    v['registry'].append([name,c['country'],c['region'],lat,lon])
    v['draftIds'][name]=ident
    v['islandFacts'][name]=dict(area=round(c['area_km2'],6),sovereignty=c['country'])
    v['draftTraits'][name]=[c['region'],c['island_type'],c['water_type'],c['ocean'],c['water_body'],c['color_families']['N'],c['color_families']['S'],c['background_names']['N'],c['background_names']['S'],c['largest_settlement']]
    review['curated'][name]=dict(areaKm2=c['area_km2'],areaSource=c['area_source']+('; '+c['area_validation_note'] if c.get('area_validation_note') else ''))
    for alias in [c['source_id'],*c.get('source_aliases',[])]:
        if alias in index_ids:
            assert alias not in v['curatedGeoNamesIds'] and alias not in review['curatedAliases'],alias
            v['curatedGeoNamesIds'].append(alias);review['curatedAliases'].append(alias)
    print('Approved preview',ident,name,flush=True)
assert len(hashes)==50
assert configs[7]['artistic_coastline_rounding']['physical_points']==21
assert configs[15]['area_validation_note']
shutil.copy2(src,dest/'geography-validation.json')
write(dest/'approval.json',{'visual_approval':'creator approved World Minerals II revision','approval_date':'2026-12-27','source_run':52074922836,'source_artifact_id':17961893873,'source_artifact_sha256':'c8c5eb2e405c5af612d9e1dd5d51bf724ded16cb08505666a8a374e9ed4022d2','release_status':'preview_only_not_registered','geographic_review_required':['000520: Benguerra published area differs from shoreline-derived area','000510/000511/000512: external source identities retained; review before chain registration'],'editions':approved})
v['previewEditions'].sort(key=lambda e:e['id'])
for key,val in v.items():s=re.sub('const '+key+'=.*?;',lambda m:'const '+key+'='+json.dumps(val,ensure_ascii=False,separators=(',',':'))+';',s,count=1)
app.write_text(s)
# Keep the server-side Find Your Island share-card allowlist synchronized.
Path('server/island-match-card-catalog.js').write_text('export default '+json.dumps({e['id']:e['name'] for e in v['previewEditions']},ensure_ascii=False,separators=(',',':'))+';\n')
review_path.write_text(json.dumps(review,ensure_ascii=False,separators=(',',':'))+'\n')
report_path=Path('docs/index-data-review.json');report=read(report_path)
report['curated_registry_entries_checked']=len(v['registry'])
report['curated_entries_with_areas']=sum('areaKm2' in x for x in review['curated'].values())
report['curated_alias_ids']=len(review['curatedAliases'])
write(report_path,report)
print('529 islands, 1,058 previews; no on-chain writes.')
