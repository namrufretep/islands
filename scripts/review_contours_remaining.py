"""Apply the artist-approved Annobon contour to the prior organic coast candidates. Retain all original assets; review only."""
import json, hashlib, re, traceback
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFont
from scipy.ndimage import distance_transform_edt
from shapely.geometry import shape
from shapely.ops import transform
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.transform import from_bounds
SIZE=2048;SS=4;WIDTH=3*85/75
import argparse,sys
from scipy.ndimage import binary_fill_holes
sys.path.insert(0,"data/collections/alphabet-000257-000308/rendering")
from coastal_mask import smooth_coast
ROOT=Path("data/collections")
LEGACY=None
CANDIDATES={}
RETAINED=set()
OUT=None
START=END=None
MISSING={317,368,380,381,388,395,400,406,408,411,414,415,416}
def digest(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def geom(p):
    data=json.loads(p.read_text())
    return shape(data["geometry"] if data.get("type")=="Feature" else data)
def render_pair(ID,registry):
    assert START<=int(ID)<=END
    entries=[e for e in registry if e["islandId"]==ID]
    assert len(entries)==2
    reference=Path("public/drafts/000004/000004-N-draft.svg").read_text()
    assert 'stroke="#143d32" stroke-width="3" stroke-linejoin="round"' in reference
    meta=json.loads(Path("public"+entries[0]["image"]).with_suffix(".json").read_text())
    sources=list((ROOT/"next-000317-000418/review").glob(ID+"-"+meta["slug"]+"-coastline.geojson")) if int(ID)>=317 else list(ROOT.glob("*/"+ID+"-"+meta["slug"]+"-coastline.geojson"))
    assert len(sources)==1 and sources[0].is_file()
    coast_geo=geom(sources[0])
    water_geo=geom(sources[0].with_name(sources[0].name.replace("-coastline.geojson","-water.geojson")))
    sheet=Image.new("RGB",(1440,2*550),"#eee8df")
    draw=ImageDraw.Draw(sheet);font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",19)
    report=[]
    for k,e in enumerate(entries):
        direction=e["id"][-1]
        src=Path("public"+e["image"])
        m=json.loads(src.with_suffix(".json").read_text())
        assert digest(src)==m["artwork_sha256"] and m["id"]==ID and m["edition"]==direction
        assert e["status"]=="Preview" and src.parent.name!="annobon-contour-20261130"
        already_smooth=int(ID)>=317
        if already_smooth:assert src.parent.name=="alphabet-organic-coast-20261130" and m["smooth_coast"] and m["coastal_mask_supersample"]==4
        registered_src=src;registered_meta=m.copy()
        candidate=CANDIDATES.get(e["id"])
        if candidate:
            src=LEGACY/(e["id"]+"-draft.png")
            m=json.loads(src.with_suffix(".json").read_text())
            assert digest(src)==candidate["sha256"]==m["artwork_sha256"]
            assert digest(registered_src)==candidate["original_sha256"]==m["original_artwork_sha256"]
            assert candidate["original_image"]==e["image"] and abs(candidate["area_change_percent"])<1
            assert m["palette"]==registered_meta["palette"] and m["bounds_m"]==registered_meta["bounds_m"]
        else:assert already_smooth or e["id"] in RETAINED
        assert m["orientation_degrees"]==(0 if direction=="N" else 180)
        project=Transformer.from_crs("EPSG:4326",m["projection"],always_xy=True).transform
        coast=transform(project,coast_geo);water=transform(project,water_geo)
        x0,y0,x1,y1=coast.bounds;cx=(x0+x1)/2;cy=(y0+y1)/2;full=m["artwork_meters_per_pixel"]*SIZE
        assert abs(full-max(x1-x0,y1-y0)/.85)<max(.01,full*.0001)
        assert np.allclose(m["bounds_m"],[x0,y0,x1,y1],atol=.01,rtol=0)
        bounds=(cx-full/2,cy-full/2,cx+full/2,cy+full/2)
        tx=from_bounds(*bounds,SIZE,SIZE)
        land=rasterize([(coast,1)],out_shape=(SIZE,SIZE),transform=tx,dtype="uint8").astype(bool)
        wet=rasterize([(water,1)],out_shape=(SIZE,SIZE),transform=tx,dtype="uint8").astype(bool) if not water.is_empty else np.zeros_like(land)
        # A continuous inner vector band with round joins, not a second offset silhouette.
        # Exclude interior holes: the contour is for the outer shoreline only.
        from shapely.geometry import Polygon
        from shapely.ops import unary_union
        polygons=[coast] if coast.geom_type=="Polygon" else list(coast.geoms)
        filled=unary_union([Polygon(p.exterior) for p in polygons])
        ring=coast.intersection(filled.boundary.buffer(WIDTH*m["artwork_meters_per_pixel"],join_style=1))
        n=SIZE*SS
        high=rasterize([(ring,255)],out_shape=(n,n),transform=from_bounds(*bounds,n,n),dtype="uint8")
        coverage=np.array(Image.fromarray(high).resize((SIZE,SIZE),Image.Resampling.BOX))
        del high
        if candidate or already_smooth:
            # Match the exact previously rendered, rounded silhouette, not the old vector edge.
            alpha=np.asarray(smooth_coast(coast,bounds),dtype=np.float32)/255
            newland=alpha>=.5
            # Use the same inner width and full opacity as the Annobon reference;
            # follow the antialiased boundary while excluding internal holes.
            filledmask=binary_fill_holes(newland)
            depth=distance_transform_edt(filledmask)
            coverage=np.rint(np.clip(WIDTH+.5-depth,0,1)*alpha*255).astype("uint8")
            land=newland
        if direction=="S":
            land=land[::-1,::-1].copy();wet=wet[::-1,::-1].copy();coverage=coverage[::-1,::-1].copy()
        protected=distance_transform_edt(~wet)<=3 if wet.any() else wet
        depth=distance_transform_edt(land)
        # Subpixel channels can disappear in the final binary mask. Never paint
        # a vector band across their apparent interior in the actual PNG.
        clipped=int(np.count_nonzero((coverage>0)&land&~protected&(depth>WIDTH+2)))
        original_land=rasterize([(coast,1)],out_shape=(SIZE,SIZE),transform=tx,dtype="uint8").astype(bool)
        if direction=="S":original_land=original_land[::-1,::-1].copy()
        original_depth=np.where(original_land,distance_transform_edt(original_land),distance_transform_edt(~original_land))
        coverage[~land|protected|(depth>WIDTH+2)|(original_depth>8)]=0
        # Madagascar uses the first palette color at full opacity. The raster
        # coverage supplies subpixel antialiasing without a gray/black outline.
        color=m["palette"][0]
        original=Image.open(src).convert("RGB")
        result=Image.composite(Image.new("RGB",original.size,color),original,Image.fromarray(coverage))
        a=np.array(original);b=np.array(result);changed=np.any(a!=b,axis=2)
        assert not np.any(changed&~land) and not np.any(changed&protected)
        assert not np.any(changed&(distance_transform_edt(land)>WIDTH+2))
        assert changed.any()
        # Original interior, background and water must remain unchanged outside
        # the previous organic coast edit band as well.
        registered=np.asarray(Image.open(registered_src).convert("RGB"))
        assert np.array_equal(b[original_depth>8],registered[original_depth>8])
        assert np.array_equal(b[wet],registered[wet])
        target=OUT/(ID+"-"+direction+"-contour.png")
        result.save(target,dpi=(300,300),optimize=True)
        stats={"id":ID,"name":e["name"],"original_image":e["image"],"edition":direction,"contour_color":color,"width_px":WIDTH,"opacity":1,"supersample":SS,"changed_pixels":int(changed.sum()),"clipped_subpixel_interior_pixels":clipped,"outside_land_changes":0,"water_changes":0,"original_sha256":digest(registered_src),"contour_base_sha256":digest(src),"organic_base_used":bool(candidate or already_smooth),"new_sha256":digest(target),"visual_review":"pending"}
        report.append(stats)
        (target.with_suffix(".json")).write_text(json.dumps({**m,"artwork_sha256":digest(target),"original_artwork_sha256":digest(registered_src),"contour_base_sha256":digest(src),"contour":stats},indent=2,ensure_ascii=False)+"\n")
        # Paired full view and equal-scale 2x crops of the actual northern coast.
        ys,xs=np.where(changed);idx=np.argmin(ys);x=int(xs[idx]);y=int(ys[idx]);x=max(110,min(SIZE-110,x));y=max(110,min(SIZE-110,y))
        crop=(x-110,y-110,x+110,y+110)
        for j,(im,label) in enumerate([(Image.open(registered_src).convert("RGB"),"Original"),(result,"Restored contour")]):
            yy=k*550;xx=j*720
            draw.text((xx+10,yy+8),f"{e['name']} {direction} · {label}",font=font,fill="#183d29")
            sheet.paste(im.resize((490,490),Image.Resampling.LANCZOS),(xx+4,yy+40))
            sheet.paste(im.crop(crop).resize((216,216),Image.Resampling.NEAREST),(xx+498,yy+40))
            draw.text((xx+498,yy+260),"100% edge crop",font=font,fill="#183d29")
        print(json.dumps(stats),flush=True)
    sheet.save(OUT/(ID+"-comparison.jpg"),quality=95)
    return report
def main():
    global LEGACY,CANDIDATES,RETAINED,OUT,START,END
    parser=argparse.ArgumentParser()
    parser.add_argument("--legacy",type=Path)
    parser.add_argument("--start",type=int,required=True)
    parser.add_argument("--end",type=int,required=True)
    args=parser.parse_args()
    START,END=args.start,args.end
    assert (START,END) in ((153,204),(205,256),(257,316),(317,368),(369,418))
    OUT=Path("review-output")/f"contours-{START}-{END}"
    OUT.mkdir(parents=True,exist_ok=True)
    LEGACY=args.legacy
    expected={f"{i:06d}-{d}" for i in range(START,END+1) if i not in MISSING for d in ("N","S")}
    if END<=316:
        assert LEGACY is not None
        report=json.loads((LEGACY/"report.json").read_text());assert not report["failed"]
        CANDIDATES={r["id"]+"-"+r["edition"]:r for r in report["completed"]}
        RETAINED={k for r in report["unchanged"] for k in r["edition_ids"]}
        assert set(CANDIDATES)|RETAINED==expected and not (set(CANDIDATES)&RETAINED)
    else:assert LEGACY is None
    registry=json.loads(re.search(r"const previewEditions=(.*?);",Path("src/main.js").read_text()).group(1))
    assert {e["id"] for e in registry if START<=int(e["islandId"])<=END}==expected
    report=[];failed=[]
    for i in range(START,END+1):
        if i in MISSING:continue
        ident=f"{i:06d}"
        try:
            pair=render_pair(ident,registry)
            assert len(pair)==2 and {r["edition"] for r in pair}=={"N","S"}
            report.extend(pair)
            print(ident,"verified pair",flush=True)
        except Exception as exc:
            failed.append({"id":ident,"error":repr(exc),"traceback":traceback.format_exc()})
            traceback.print_exc()
            for p in OUT.glob(ident+"-*"):p.unlink()
            print(ident,"BLOCKED",repr(exc),flush=True)
    assert len(report)+2*len(failed)==len(expected)
    (OUT/"report.json").write_text(json.dumps({"completed":report,"failed":failed,"visual_review":"pending","missing_unrendered":[f"{i:06d}" for i in sorted(MISSING) if START<=i<=END]},ensure_ascii=False,indent=2)+"\n")
    print("Completed",len(report),"Blocked pairs",len(failed),flush=True)
    if failed:raise SystemExit(1)
if __name__=="__main__":main()
