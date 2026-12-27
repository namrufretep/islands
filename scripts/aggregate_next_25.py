"""Combine only passing pairs from the first and correction runs, verify and build contact sheets."""
from pathlib import Path
import json, hashlib, shutil
from PIL import Image,ImageDraw,ImageFont
roots=[Path("first-artifacts"),Path("retry-artifacts"),Path("refine-artifacts")]
base=Path("data/collections/next-000505-000529")
target=Path("review-output")
preview=base/"review"
target.mkdir(exist_ok=True)
preview.mkdir(parents=True,exist_ok=True)
records={}
for root in roots:
    for result in sorted(root.glob("data/collections/next-000505-000529/batch-*/result.json")):
        for record in json.loads(result.read_text())["completed"]:
            ident=record["id"]
            if ident in records and (root.name!="refine-artifacts" or ident not in {"000513","000519","000521"}): raise ValueError("Unexpected duplicate completed ID "+ident)
            records[ident]=(record,root,result.parent)
expected=[f"{i:06d}" for i in range(505,530)]
assert sorted(records)==expected, f"Missing: {set(expected)-set(records)}"
assert len({r[0]["source_id"] for r in records.values()})==25
for ident in expected:
    c,root,geo=records[ident]
    if c.get("identity_source","").startswith("https://www.geonames.org/geonames:"):
        c["identity_source"]=c["identity_source"].replace("/geonames:","/")
    src=root/"public/drafts"/ident/"bouvet-mineral-world-20261227"
    dest=target/"artworks"/ident
    dest.mkdir(parents=True,exist_ok=True)
    for e in ["N","S"]:
        png=src/(ident+"-"+e+"-draft.png")
        meta=json.loads(png.with_suffix(".json").read_text())
        with Image.open(png) as im: assert im.size==(2048,2048)
        assert meta["artwork_sha256"]==hashlib.sha256(png.read_bytes()).hexdigest()
        assert meta["land_coverage_fraction"]>=.995 and meta["smooth_coast"] and meta["coastal_rim_width_px"]==3.4
        shutil.copy2(png,dest/png.name)
        meta["identity_source"]=c["identity_source"]
        (dest/png.with_suffix(".json").name).write_text(json.dumps(meta,ensure_ascii=False,indent=2)+"\n")
    for path in geo.glob(ident+"-*"):
        if path.is_file():shutil.copy2(path,dest/path.name)
def make(ids,file,columns,tile):
    h=tile+32
    sheet=Image.new("RGB",(columns*tile,((len(ids)*2+columns-1)//columns)*h),"#e4e0d7")
    draw=ImageDraw.Draw(sheet)
    font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",max(14,tile//17))
    for i,ident in enumerate(ids):
        c=records[ident][0]
        for j,e in enumerate(("N","S")):
            x,y=(i*2+j)%columns*tile,(i*2+j)//columns*h
            with Image.open(target/"artworks"/ident/(ident+"-"+e+"-draft.png")) as im:
                sheet.paste(im.convert("RGB").resize((tile,tile),Image.Resampling.LANCZOS),(x,y))
            draw.text((x+4,y+tile+6),ident+" "+e+" "+c["name"][:27],font=font,fill="#183329")
    sheet.save(file,quality=92,optimize=True)
make(expected,preview/"ISLANDS_000505-000529-contact-sheet.jpg",10,260)
for i in range(5):make(expected[i*5:(i+1)*5],preview/f"ISLANDS_{expected[i*5]}-{expected[i*5+4]}.jpg",2,396)
summary=[records[ident][0] for ident in expected]
(preview/"verified-review.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2)+"\n")
shutil.copytree(preview,target/"review",dirs_exist_ok=True)
print("Verified",len(summary),"islands,",len(list((target/"artworks").rglob("*.png"))),"2048px artworks")
