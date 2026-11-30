import hashlib,json,re,shutil,sys
from pathlib import Path
from PIL import Image
sha=lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
path=Path('src/main.js');source=path.read_text()
assert 'const collectionReleased=false;' in source and 'const publishedEditions=[];' in source
pattern=r'const previewEditions=(.*?);'
entries=json.loads(re.search(pattern,source).group(1))
assert len(entries)==810 and len({e['islandId'] for e in entries})==405
original={e['id']:dict(e) for e in entries}
start,end=map(int,sys.argv[1:3])
assert (start,end) in ((153,204),(205,256),(257,316),(317,368),(369,418))
missing={317,368,380,381,388,395,400,406,408,411,414,415,416}
expected={f'{i:06d}-{d}' for i in range(start,end+1) if i not in missing for d in ('N','S')}
assert {e['id'] for e in entries if start<=int(e['islandId'])<=end}==expected
records={}
root=Path('review-output')/f'contours-{start}-{end}'
r=json.loads((root/'report.json').read_text())
assert not r['failed']
assert set(r['missing_unrendered'])=={f'{i:06d}' for i in missing if start<=i<=end}
assert len(r['completed'])==len(expected)
for item in r['completed']:
    key=item['id']+'-'+item['edition']
    assert key in expected and key not in records
    records[key]=(root,item)
assert set(records)==expected
staged=[]
for e in entries:
    if e['id'] not in expected:continue
    root,r=records[e['id']]
    i,d=e['id'].rsplit('-',1)
    assert e['status']=='Preview' and e['image']==r['original_image']
    src=root/(e['id']+'-contour.png')
    m=json.loads(src.with_suffix('.json').read_text())
    old=Path('public'+e['image'])
    om=json.loads(old.with_suffix('.json').read_text())
    assert sha(old)==om['artwork_sha256']==r['original_sha256']==m['original_artwork_sha256']
    assert sha(src)==r['new_sha256']==m['artwork_sha256']
    assert m['id']==i and m['edition']==d
    assert r['outside_land_changes']==r['water_changes']==0
    assert r['changed_pixels']>0 and abs(r['width_px']-3.4)<1e-8 and r['opacity']==1 and r['supersample']==4
    assert r['contour_color']==om['palette'][0]
    for k in ('palette','background','projection','bounds_m','orientation_degrees','water_count','lighting','area_km2'):
        assert m.get(k)==om.get(k),(e['id'],k)
    with Image.open(src) as im:assert im.size==(2048,2048)
    dest=Path('public/drafts')/i/'annobon-contour-20261130'/(e['id']+'-draft.png')
    assert not dest.exists()
    staged.append((e,src,dest,m))
assert len(staged)==len(expected)
for e,src,dest,m in staged:
    dest.parent.mkdir(parents=True,exist_ok=True)
    shutil.copy2(src,dest)
    dest.with_suffix('.json').write_text(json.dumps({**m,'integration_status':'approved_for_preview','visual_review':'pending_individual_visual_review'},ensure_ascii=False,indent=2)+'\n')
    e['image']='/'+str(dest.relative_to('public'))
assert all(e==original[e['id']] for e in entries if e['id'] not in expected)
path.write_text(re.sub(pattern,lambda _: 'const previewEditions='+json.dumps(entries,ensure_ascii=False,separators=(',',':'))+';',source,count=1))
print(f'Validated and staged {len(staged)} contour previews. All other {810-len(staged)} entries unchanged. Mint closed.')
