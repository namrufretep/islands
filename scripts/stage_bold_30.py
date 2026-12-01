"""Stage only verified island pairs from archived rendering runs, on a review branch."""
import argparse, hashlib, json, re, shutil, subprocess, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import shape, Point, LineString
from shapely.ops import transform
from pyproj import Transformer
import numpy as np
from scipy.ndimage import distance_transform_edt
from rasterio.features import rasterize
from rasterio.transform import from_bounds
sys.path.insert(0,str(Path("data/collections/alphabet-000257-000308/rendering").resolve()))
from coastal_mask import smooth_coast,darkest
p=argparse.ArgumentParser()
p.add_argument("--archive",type=Path,action="append",required=True)
a=p.parse_args()
base=Path("data/collections/next-000475-000504")
dest=base/"review"
dest.mkdir(parents=True,exist_ok=True)
edition="bouvet-mineral-composed-bold-20261201"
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
done=[];blocked=[];coast_review=[]
for ident,(root,source,c) in sorted(selected.items()):
    name=c["name"]
    try:
        assert 475<=int(ident)<=504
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
        # Reconstruct the exact rendered shoreline mask in artwork space.
        lon,lat=c["reference"]
        crs=f"+proj=aeqd +lat_0={lat} +lon_0={lon} +datum=WGS84 +units=m +no_defs"
        project=Transformer.from_crs("EPSG:4326",crs,always_xy=True).transform
        coast_projected=transform(project,g)
        water_projected=transform(project,shape(json.loads(water.read_text())))
        x0,y0,x1,y1=coast_projected.bounds
        extent=max(x1-x0,y1-y0);full=extent/.85;cx=(x0+x1)/2;cy=(y0+y1)/2
        bounds=(cx-full/2,cy-full/2,cx+full/2,cy+full/2)
        alpha=np.asarray(smooth_coast(coast_projected,bounds),dtype=np.uint8)
        d=distance_transform_edt(alpha>=128)
        core=(alpha==255)&(d>=1)&(d<=2.9)
        if not water_projected.is_empty:
            core &= rasterize([(water_projected,255)],out_shape=(2048,2048),transform=from_bounds(*bounds,2048,2048),dtype="uint8")==0
        # Long nearly straight stretches are review flags, not automatically
        # inaccurate: genuine cliffs or beaches can be straight.
        parts=[coast_projected] if coast_projected.geom_type=="Polygon" else list(coast_projected.geoms)
        maxseg=0
        for part in parts:
            line=LineString(part.exterior.coords).simplify(extent/350,preserve_topology=False)
            coords=list(line.coords)
            maxseg=max(maxseg,max((Point(a).distance(Point(b)) for a,b in zip(coords,coords[1:])),default=0))
        coast_review.append(dict(id=ident,name=name,max_straight_fraction=round(maxseg/extent,4),review_flag=maxseg/extent>.18,coastline_points=c["coastline_points"]))
        pair=[];rim_evidence={}
        for e in ("N","S"):
            matches=list(root.rglob(ident+"-"+e+"-draft.png"))
            assert len(matches)==1,(ident,e,len(matches))
            png=matches[0]
            m=json.loads(png.with_suffix(".json").read_text())
            with Image.open(png) as im:
                assert im.size==(2048,2048)
                pixels=np.asarray(im.convert("RGB"))
                assert all(abs(v-300)<.1 for v in im.info["dpi"])
            rim_core=core if e=="N" else np.rot90(core,2)
            assert m["coastal_rim_color"]==darkest(m["palette"])
            colour=np.array([int(m["coastal_rim_color"][i:i+2],16) for i in (1,3,5)])
            count=int(rim_core.sum())
            exact=int(np.count_nonzero(np.all(pixels[rim_core]==colour,axis=1)))
            assert count>100 and exact/count>.99,(ident,e,count,exact)
            rim_evidence[e]=dict(core_pixels=count,matching_darkest_colour_pixels=exact,match_fraction=exact/count)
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
            target=out/png.with_suffix('.json').name
            m=json.loads(target.read_text());m['coastal_rim_pixel_verification']=rim_evidence[m['edition']];target.write_text(json.dumps(m,ensure_ascii=False,indent=2)+'\n')
        done.append(c);prior.append((name,g));known_aliases.update([c["source_id"],*c.get("source_aliases",[])])
    except Exception as exc:
        blocked.append({"id":ident,"name":name,"error":str(exc)})
        print("BLOCKED",ident,name,repr(exc),flush=True)
assert {c["id"] for c in done}=={f"{n:06d}" for n in range(475,505)} and not blocked,"All 30 new pairs must pass"
assert len({c["palettes"][e][1] for c in done for e in ("N","S")})==2*len(done)

(dest/"coast-quality-review.json").write_text(json.dumps(coast_review,ensure_ascii=False,indent=2)+"\n")
(dest/"geography-validation.json").write_text(json.dumps(done,ensure_ascii=False,indent=2)+"\n")
(dest/"integration-report.json").write_text(json.dumps({"included":len(done),"not_rendered":[f"{i:06d}" for i in range(475,505) if f"{i:06d}" not in selected and f"{i:06d}" not in existing.values()],"excluded":blocked,"visual_review":"pending; technical preview only; not production"},ensure_ascii=False,indent=2)+"\n")
# Contact sheets with the exact source artwork pixels resized for review.
font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",15)
for start in range(0,len(done),10):
    group=done[start:start+10];w=252;h=286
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
    sheet.save(dest/f"review-{start//10+1:02d}.jpg",quality=90)
# Existing app registrar only creates unminted preview records.
subprocess.run([sys.executable,"data/collections/alphabet-000257-000308/rendering/register_alphabet_collection.py","--source",str(dest),"--edition-dir",edition],check=True)
print("Staged",len(done),"island pairs for visual review; no NFTs minted.")
