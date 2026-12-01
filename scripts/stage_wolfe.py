"""Stage only verified island pairs from archived rendering runs, on a review branch."""
import argparse, hashlib, json, re, shutil, subprocess, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import shape, Point
p=argparse.ArgumentParser()
p.add_argument("--archive",type=Path,action="append",required=True)
a=p.parse_args()
base=Path("data/collections/missing-13-20261201")
dest=base/"review-final"
dest.mkdir(parents=True,exist_ok=True)
edition="bouvet-mineral-gap13-20261201"
app=Path("src/main.js").read_text()
registry=json.loads(re.search(r"const registry=(.*?);",app).group(1))
existing=json.loads(re.search(r"const draftIds=(.*?);",app).group(1))
known_aliases=set(json.loads(re.search(r"const curatedGeoNamesIds=(.*?);",app).group(1)))
# Later archive wins, but only completed candidates are eligible.
selected={}
for root in a.archive:
    for f in root.rglob("result.json"):
        for c in json.loads(f.read_text())["completed"]:
            selected[c["id"]]=(root,f.parent,c)
prior=[]
for f in Path("data/collections").rglob("*-coastline.geojson"):
    if dest not in f.parents:prior.append((str(f),shape(json.loads(f.read_text()))))
done=[];blocked=[]
for ident,(root,source,c) in sorted(selected.items()):
    name=c["name"]
    try:
        assert int(ident) in {317,368,380,381,388,395,400,406,408,411,414,415,416}
        assert ident not in existing.values() and name not in existing
        assert not known_aliases.intersection([c["source_id"],*c.get("source_aliases",[])])
        prefix=ident+"-"+c["slug"]
        coast=source/(prefix+"-coastline.geojson")
        water=source/(prefix+"-water.geojson")
        g=shape(json.loads(coast.read_text()))
        assert g.is_valid and g.covers(Point(*c["reference"]))
        for oldname,_,_,lat,lon,*_ in registry:
            if isinstance(lat,(int,float)) and isinstance(lon,(int,float)):
                assert not g.covers(Point(lon,lat)),oldname
        for label,old in prior:
            if not old.is_empty and g.intersects(old):
                assert g.intersection(old).area/max(1e-14,min(g.area,old.area))<.8,label
        pair=[]
        for e in ("N","S"):
            matches=list(root.rglob(ident+"-"+e+"-draft.png"))
            assert len(matches)==1,(ident,e,len(matches))
            png=matches[0]
            m=json.loads(png.with_suffix(".json").read_text())
            with Image.open(png) as im:assert im.size==(2048,2048)
            assert m["artwork_sha256"]==hashlib.sha256(png.read_bytes()).hexdigest()
            assert m["land_coverage_fraction"]>=.995 and 3<=len(m["palette"])<=6
            assert m["palette_with_background_count"]==len(m["palette"])+1<=7
            assert m["smooth_coast"] and m["coastal_rim_width_px"]==3.4
            assert m["coastal_rim_color"] in m["palette"] and m["style_reference"]["reference"].startswith("Bouvetøya")
            assert m["orientation_degrees"]==(0 if e=="N" else 180)
            assert m["political_boundaries"] is False
            assert m["background"]==c["palettes"][e][1]
            assert m["palette"]==c["palettes"][e][0]
            assert m["name"]==name and m["id"]==ident and m["edition"]==e
            pair.append(png)
        for f in [coast,water,source/(prefix+".json"),*source.glob(ident+"-osm.json.gz"),*source.glob(ident+"-source.json.gz"),*source.glob(ident+"-ohn-*.json.gz")]:shutil.copy2(f,dest/f.name)
        out=Path("public/drafts")/ident/edition;out.mkdir(parents=True,exist_ok=True)
        for png in pair:
            shutil.copy2(png,out/png.name)
            shutil.copy2(png.with_suffix(".json"),out/png.with_suffix(".json").name)
        done.append(c);prior.append((name,g));known_aliases.update([c["source_id"],*c.get("source_aliases",[])])
    except Exception as exc:
        blocked.append({"id":ident,"name":name,"error":str(exc)})
        print("BLOCKED",ident,name,repr(exc),flush=True)
assert {c["id"] for c in done}=={"000416"} and not blocked,"Wolfe Island pair must pass"
assert len({c["palettes"][e][1] for c in done for e in ("N","S")})==2*len(done)

(dest/"geography-validation.json").write_text(json.dumps(done,ensure_ascii=False,indent=2)+"\n")
(dest/"integration-report.json").write_text(json.dumps({"included":len(done),"not_rendered":[f"{i:06d}" for i in [317,368,380,381,388,395,400,406,408,411,414,415,416] if f"{i:06d}" not in selected and f"{i:06d}" not in existing.values()],"excluded":blocked,"visual_review":"pending; technical preview only; not production"},ensure_ascii=False,indent=2)+"\n")
# Contact sheets with the exact source artwork pixels resized for review.
font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",15)
for start in range(0,len(done),20):
    group=done[start:start+20];w=210;h=246
    sheet=Image.new("RGB",(8*w,((len(group)*2+7)//8)*h),"#e6dfd0")
    draw=ImageDraw.Draw(sheet)
    for i,c in enumerate(group):
        for j,e in enumerate(("N","S")):
            path=Path("public/drafts")/c["id"]/edition/(c["id"]+"-"+e+"-draft.png")
            with Image.open(path) as im:sheet.paste(im.convert("RGB").resize((w,w),Image.Resampling.LANCZOS),((i*2+j)%8*w,(i*2+j)//8*h))
            x=(i*2+j)%8*w;y=(i*2+j)//8*h
            label=c["id"]+" "+e+" · "+c["name"]
            while draw.textlength(label,font=font)>w-10:label=label[:-2]+"…"
            draw.text((x+5,y+w+8),label,font=font,fill="#103321")
    sheet.save(dest/f"review-{start//20+1:02d}.jpg",quality=90)
# Existing app registrar only creates unminted preview records.
subprocess.run([sys.executable,"data/collections/alphabet-000257-000308/rendering/register_alphabet_collection.py","--source",str(dest),"--edition-dir",edition],check=True)
print("Staged",len(done),"island pairs for visual review; no NFTs minted.")
