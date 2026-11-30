"""Promote the reviewed coast-only editions. No mint or registry changes."""
import hashlib,json,re,shutil,sys
from pathlib import Path
from PIL import Image
root=Path(sys.argv[1])
report=json.loads((root/"report.json").read_text())
assert len(report["completed"])==178 and not report["failed"]
records={(r["id"],r["edition"]):r for r in report["completed"]}
assert len(records)==178
path=Path("src/main.js"); source=path.read_text()
assert "const collectionReleased=false;" in source and "const publishedEditions=[];" in source
pattern=r"const previewEditions=(.*?);"
editions=json.loads(re.search(pattern,source).group(1))
assert len(editions)==810 and len({e["islandId"] for e in editions})==405
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
count=0
for e in editions:
    ident,direction=e["id"].rsplit("-",1)
    if (ident,direction) not in records:continue
    r=records.pop((ident,direction))
    assert abs(r["area_change_percent"])<1 and r["outside_band_changed_pixels"]==0
    assert e["status"]=="Preview"
    src=root/(e["id"]+"-draft.png")
    m=json.loads(src.with_suffix(".json").read_text())
    old=Path("public/drafts")/ident/"alphabet-chromatic-20261130"/src.name
    original=json.loads(old.with_suffix(".json").read_text())
    assert sha(old)==original["artwork_sha256"]==m["original_artwork_sha256"]
    assert sha(src)==r["sha256"]==m["artwork_sha256"]
    assert m["id"]==ident and m["edition"]==direction and m["orientation_degrees"]==(0 if direction=="N" else 180)
    for k in ("palette","background","projection","bounds_m","area_km2","source_id","water_count","lighting"):
        assert m[k]==original[k],(e["id"],k)
    assert m["smooth_coast"] and m["coastal_mask_supersample"]==4
    with Image.open(src) as im:assert im.size==(2048,2048)
    dest=Path("public/drafts")/ident/"alphabet-organic-coast-20261130"/src.name
    dest.parent.mkdir(parents=True,exist_ok=True)
    shutil.copy2(src,dest);shutil.copy2(src.with_suffix(".json"),dest.with_suffix(".json"))
    e["image"]="/"+str(dest.relative_to("public"))
    count+=1
assert count==178 and not records
path.write_text(re.sub(pattern,lambda _: "const previewEditions="+json.dumps(editions,ensure_ascii=False,separators=(",",":"))+";",source,count=1))
print("Verified and staged",count,"coast-only editions. Original assets preserved. Mint closed.")
