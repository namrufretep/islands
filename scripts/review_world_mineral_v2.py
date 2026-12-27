"""Check all new pairs, produce review board and side-by-side comparison."""
from pathlib import Path
import json,hashlib,shutil
from PIL import Image,ImageDraw,ImageFont
root=Path("recolour-output")
preview=Path("data/collections/next-000505-000529/review-v2")
preview.mkdir(parents=True,exist_ok=True)
records={}
for p in (root/"review").glob("part-*.json"):
    for c in json.loads(p.read_text()):
        assert c["id"] not in records
        records[c["id"]]=c
expected=[f"{i:06d}" for i in range(505,530)]
assert sorted(records)==expected
assert len({c["source_id"] for c in records.values()})==25
assert len({c["palettes"][e][1] for c in records.values() for e in ("N","S")})==50
for ident,c in records.items():
    base=root/"artworks"/ident
    assert hashlib.sha256((base/(ident+"-"+c["slug"]+"-coastline.geojson")).read_bytes()).hexdigest()==c["physical_coastline_sha256"]
    for e in ("N","S"):
        p=base/(ident+"-"+e+"-draft.png")
        m=json.loads(p.with_suffix(".json").read_text())
        assert m["artwork_sha256"]==hashlib.sha256(p.read_bytes()).hexdigest()
        assert m["artwork_sha256"]!=m["previous_artwork_sha256"][e]
        assert Image.open(p).size==(2048,2048)
        assert m["physical_coastline_preserved"] and m["coastal_rim_width_px"]==3.4
assert len(list((root/"artworks").rglob("*-draft.png")))==50
assert records["000512"]["artistic_coastline_rounding"]["intersection_over_union"]>=.925
reg="/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
bold="/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
def board(ids,file,tile=344):
    pad=20; pairgap=20; rowgap=16; cap=62; head=104
    W=tile*4+pairgap+4*pad;H=head+((len(ids)+1)//2)*(tile+cap+rowgap)+pad
    im=Image.new("RGB",(W,H),"#e9e5db");d=ImageDraw.Draw(im)
    ft=ImageFont.truetype(bold,36); fs=ImageFont.truetype(reg,21);fc=ImageFont.truetype(bold,20);sub=ImageFont.truetype(reg,16)
    d.text((pad,12),"ISLANDS / WORLD MINERALS II",font=ft,fill="#14332d")
    d.text((pad,59),f"{ids[0]}–{ids[-1]}  ·  {len(ids)} islands / {len(ids)*2} artworks",font=fs,fill="#3d5a50")
    for j,i in enumerate(ids):
        c=records[i];y=head+(j//2)*(tile+cap+rowgap);x=pad+(j%2)*(2*tile+pad+pairgap)
        for k,e in enumerate(("N","S")):
            p=root/"artworks"/i/(i+"-"+e+"-draft.png")
            with Image.open(p) as src:im.paste(src.convert("RGB").resize((tile,tile),Image.Resampling.LANCZOS),(x+k*(tile+pad),y))
            d.text((x+k*(tile+pad)+5,y+tile+3),"North-Up" if e=="N" else "South-Up",font=sub,fill="#194137")
        d.text((x+5,y+tile+23),i+"  "+c["name"],font=fc,fill="#194137")
        d.text((x+5,y+tile+44),c["country"],font=sub,fill="#3d5a50")
    im.save(file,quality=94,optimize=True)
board(expected,preview/"ISLANDS_000505-000529_World_Minerals_II.jpg")
for i in range(0,25,5):board(expected[i:i+5],preview/f"ISLANDS_{expected[i]}-{expected[i+4]}_v2.jpg")
# Before/after, with originals alongside the revised versions.
tile=450
comparison=Image.new("RGB",(tile*2,2*(tile+44)+78),"#e9e5db")
d=ImageDraw.Draw(comparison);font=ImageFont.truetype(bold,25)
d.text((20,16),"000512  KAPUZINERINSEL",font=font,fill="#14332d")
for j,e in enumerate(("N","S")):
  for k,base in enumerate((Path("baseline/artworks/000512"),root/"artworks/000512")):
    with Image.open(base/("000512-"+e+"-draft.png")) as src:
        comparison.paste(src.convert("RGB").resize((tile,tile),Image.Resampling.LANCZOS),(tile*k,68+j*(tile+44)))
    d.text((tile*k+12,68+j*(tile+44)+tile+8),("Previous " if k==0 else "Revised ")+("North-Up" if e=="N" else "South-Up"),font=font,fill="#14332d")
comparison.save(preview/"ISLANDS_000512_Kapuzinerinsel_Comparison.jpg",quality=95)
(preview/"verified-review.json").write_text(json.dumps([records[i] for i in expected],ensure_ascii=False,indent=2)+"\n")
shutil.copytree(preview,root/"review",dirs_exist_ok=True)
print("All 25 identities, original coastline checksums and 50 distinct revised render hashes verified.")
