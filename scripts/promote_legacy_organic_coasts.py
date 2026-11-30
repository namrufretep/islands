"""Promote explicitly visually approved legacy pairs only; never modify mint state.
Usage: python scripts/promote_legacy_organic_coasts.py ARCHIVES APPROVAL_JSON
Approval JSON: {"approved_islands":["000101", ...]}.
Each approved ID must have a successful complete pair in the reports.
"""
import json,re,hashlib,shutil,sys
from pathlib import Path
from PIL import Image
root=Path(sys.argv[1]);approval=json.loads(Path(sys.argv[2]).read_text())
approved=approval["approved_islands"]
assert approved and len(set(approved))==len(approved)
assert all(isinstance(i,str) and len(i)==6 and 101<=int(i)<=316 for i in approved)
reports=list(root.rglob("report.json"));assert len(reports)==4
records={};accounted=[]
for p in reports:
    r=json.loads(p.read_text())
    for item in r["completed"]:
        key=item["id"]+"-"+item["edition"]
        assert key not in records
        records[key]=(p.parent,item);accounted.append(key)
    accounted.extend(k for u in r["unchanged"] for k in u["edition_ids"])
    accounted.extend(f["id"]+"-"+e for f in r["failed"] for e in ("N","S"))
assert len(accounted)==432 and set(accounted)=={f"{i:06d}-{e}" for i in range(101,317) for e in ("N","S")}
expected={i+"-"+e for i in approved for e in ("N","S")}
assert expected<=set(records)
path=Path("src/main.js"); source=path.read_text()
assert "const collectionReleased=false;" in source and "const publishedEditions=[];" in source
pattern=r"const previewEditions=(.*?);"
entries=json.loads(re.search(pattern,source).group(1))
assert len(entries)==810 and len({e["islandId"] for e in entries})==405
original_entries={e["id"]:dict(e) for e in entries}
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
prepared=[]
for e in entries:
    if e["id"] not in expected:continue
    folder,r=records[e["id"]]
    ident,direction=e["id"].rsplit("-",1)
    assert e["status"]=="Preview" and e["image"]==r["original_image"]
    src=folder/(e["id"]+"-draft.png")
    old=Path("public"+e["image"])
    m=json.loads(src.with_suffix(".json").read_text())
    om=json.loads(old.with_suffix(".json").read_text())
    assert sha(old)==om["artwork_sha256"]==r["original_sha256"]==m["original_artwork_sha256"]
    assert sha(src)==r["sha256"]==m["artwork_sha256"]
    assert m["id"]==ident and m["edition"]==direction and abs(r["area_change_percent"])<1
    assert r["outside_band_changed_pixels"]==0 and m["smooth_coast"]
    for k in ("palette","background","projection","bounds_m","area_km2","source_id","water_count","lighting","orientation_degrees"):
        assert m[k]==om[k],(e["id"],k)
    with Image.open(src) as im:assert im.size==(2048,2048)
    dest=Path("public/drafts")/ident/"alphabet-organic-coast-legacy-20261130"/src.name
    assert not dest.exists(),dest
    prepared.append((e,src,dest))
assert len(prepared)==len(expected)
for e,src,dest in prepared:
    dest.parent.mkdir(parents=True,exist_ok=True)
    shutil.copy2(src,dest);shutil.copy2(src.with_suffix(".json"),dest.with_suffix(".json"))
    e["image"]="/"+str(dest.relative_to("public"))
assert all(e==original_entries[e["id"]] for e in entries if e["id"] not in expected)
path.write_text(re.sub(pattern,lambda _: "const previewEditions="+json.dumps(entries,ensure_ascii=False,separators=(",",":"))+";",source,count=1))
print("Staged",len(prepared),"explicitly approved editions. All other entries preserved. Mint closed.")
