"""Review-only corrections for flagged legacy island pairs, IDs 101–316. Preserve all originals and verify each pair before staging."""
import argparse,csv,json, hashlib, math, sys,re
from pathlib import Path
import numpy as np
from PIL import Image,ImageFilter,ImageDraw,ImageFont
from scipy.ndimage import distance_transform_edt
from rasterio.features import rasterize
from rasterio.transform import from_bounds
from shapely.geometry import shape
from shapely.ops import transform
from pyproj import Transformer
sys.path.insert(0,str(Path("data/collections/alphabet-000257-000308/rendering")))
from coastal_mask import smooth_coast,inner_rim,darkest
OUT=None
SIZE=2048
def rgb(c):return np.array([int(c[i:i+2],16) for i in (1,3,5)],dtype=np.float32)
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def render(c,e,coast,water):
    ident=c["id"];assert 101<=int(ident)<=316
    src=Path("public"+c["entries"][e]["image"])
    m=json.loads(src.with_suffix(".json").read_text());assert digest(src)==m["artwork_sha256"]
    assert m["id"]==ident and m["edition"]==e and m["orientation_degrees"]==(0 if e=="N" else 180)
    x0,y0,x1,y1=m["bounds_m"];cx=(x0+x1)/2;cy=(y0+y1)/2;full=m["artwork_meters_per_pixel"]*SIZE
    assert abs(full-max(x1-x0,y1-y0)/.85)<max(.01,full*.0001)
    bounds=(cx-full/2,cy-full/2,cx+full/2,cy+full/2);tx=from_bounds(*bounds,SIZE,SIZE)
    alpha=smooth_coast(coast,bounds)
    old=rasterize([(coast,1)],out_shape=(SIZE,SIZE),transform=tx,dtype="uint8").astype(bool)
    water_pixels=rasterize([(water,1)],out_shape=(SIZE,SIZE),transform=tx,dtype="uint8").astype(bool) if not water.is_empty else np.zeros_like(old)
    if e=="S":
        alpha=alpha.rotate(180);old=old[::-1,::-1].copy();water_pixels=water_pixels[::-1,::-1].copy()
    original=Image.open(src).convert("RGB");base=np.array(original);a=np.asarray(alpha);new=a>=128
    dist=np.where(old,distance_transform_edt(old),distance_transform_edt(~old))
    assert old.any() and new.any()
    area=100*(new.sum()/old.sum()-1)
    assert abs(area)<1 and not np.any((new!=old)&(dist>6))
    # Do not alter inland waters or their immediate shoreline.
    protected=distance_transform_edt(~water_pixels)<=3 if water_pixels.any() else water_pixels
    indices=distance_transform_edt(~old,return_distances=False,return_indices=True)
    art=Image.fromarray(base[tuple(indices)])
    art=Image.composite(Image.new("RGB",art.size,darkest(m["palette"])),art,inner_rim(alpha))
    yy,xx=np.mgrid[0:512,0:512]
    wash=(.5-(.6*xx+.4*yy)/511)[...,None]*.09
    if "horizontal_light_vector" in m["lighting"]:
        lx,ly=m["lighting"]["horizontal_light_vector"]
        wash=(((xx-255.5)*lx+(yy-255.5)*ly)/(511*math.sqrt(2)))[...,None]*.09
    b=rgb(m["background"])[None,None,:]
    field=np.clip(b+(255-b)*np.maximum(wash,0)+b*np.minimum(wash,0),0,255).astype("uint8")
    canvas=Image.fromarray(field).resize((SIZE,SIZE),Image.Resampling.BILINEAR).convert("RGBA")
    shadow=Image.new("RGBA",canvas.size,tuple(np.maximum(rgb(m["background"])*.36,8).astype("uint8"))+(0,))
    bouvet=m.get("render_style")=="bouvet-original"
    opacity=m.get("shadow_opacity",.08 if bouvet else .20)
    shadow.putalpha(alpha.filter(ImageFilter.GaussianBlur(15)).point(lambda x:round(x*opacity)))
    canvas.alpha_composite(shadow,dest=tuple(m["lighting"].get("shadow_offset_px",(4,7) if bouvet else (11,19))))
    art=art.convert("RGBA");art.putalpha(alpha);canvas.alpha_composite(art)
    out=np.array(canvas.convert("RGB"));keep=(dist>8)|protected;out[keep]=base[keep]
    assert np.array_equal(out[keep],base[keep])
    assert np.array_equal(out[water_pixels],base[water_pixels])
    target=OUT/f"{ident}-{e}-draft.png";Image.fromarray(out).save(target,dpi=(300,300),optimize=True)
    new_meta={**m,"artwork_sha256":digest(target),"original_artwork_sha256":m["artwork_sha256"],"smooth_coast":True,"coastal_mask_supersample":4,"coastal_rounding_max_px":6,"coastal_rim_width_px":1.8,"coastal_rim_color":darkest(m["palette"]),"visual_review":"pending"}
    target.with_suffix(".json").write_text(json.dumps(new_meta,ensure_ascii=False,indent=2)+"\n")
    return {"id":ident,"name":m["name"],"edition":e,"area_change_percent":area,"protected_water_pixels":int(water_pixels.sum()),"outside_band_changed_pixels":0,"sha256":digest(target),"original_sha256":m["artwork_sha256"],"original_image":c["entries"][e]["image"],"status":"candidate"}
def read_geo(path):
    data=json.loads(path.read_text())
    return shape(data["geometry"] if data.get("type")=="Feature" else data)
def main():
    global OUT
    p=argparse.ArgumentParser()
    p.add_argument("--start",type=int,required=True);p.add_argument("--end",type=int,required=True)
    p.add_argument("--audit",type=Path,required=True)
    args=p.parse_args();assert 101<=args.start<=args.end<=316
    OUT=Path("review-output/legacy-organic-coasts")/f"{args.start}-{args.end}"
    OUT.mkdir(parents=True,exist_ok=True)
    entries=json.loads(re.search(r"const previewEditions=(.*?);",Path("src/main.js").read_text()).group(1))
    by_id={e["id"]:e for e in entries}
    audits={}
    for path in args.audit.rglob("report.json"):
        report=json.loads(path.read_text())
        assert not report["blocked"]
        for r in report["screened"]:
            assert r["id"] not in audits
            audits[r["id"]]=r
    expected=[f"{i:06d}-{e}" for i in range(args.start,args.end+1) for e in ("N","S")]
    assert all(k in audits and k in by_id for k in expected)
    done=[];failed=[];unchanged=[]
    for i in range(args.start,args.end+1):
        ident=f"{i:06d}"; pair_ids=[ident+"-N",ident+"-S"]
        try:
            a,b=[audits[k] for k in pair_ids]
            assert a["source"]==b["source"]
            pair={e:by_id[ident+"-"+e] for e in ("N","S")}
            for k in pair_ids:assert audits[k]["image"]==by_id[k]["image"],"Registry changed since audit"
            # Water review alone is not a reason to alter a good island.
            flags=sorted(set(a["flags"]+b["flags"])-{"water detail review"})
            if not flags:
                unchanged.append({"id":ident,"name":a["name"],"reason":"No automatic coastline or rim flag; retain original pair","edition_ids":pair_ids})
                print(ident,a["name"],"retained",flush=True);continue
            src=Path(a["source"]);assert src.name.startswith(ident+"-") and src.is_file()
            geo=read_geo(src);water=read_geo(src.with_name(src.name.replace("-coastline.geojson","-water.geojson")))
            m=json.loads(Path("public"+pair["N"]["image"]).with_suffix(".json").read_text())
            m2=json.loads(Path("public"+pair["S"]["image"]).with_suffix(".json").read_text())
            assert m["projection"]==m2["projection"] and m["bounds_m"]==m2["bounds_m"]
            project=Transformer.from_crs("EPSG:4326",m["projection"],always_xy=True).transform
            coast=transform(project,geo);water=transform(project,water)
            c={"id":ident,"entries":pair}
            results=[render(c,e,coast,water) for e in ("N","S")]
            for r in results:r["audit_flags"]=flags
            done.extend(results);print(ident,a["name"],"verified pair",flush=True)
        except Exception as exc:
            failed.append({"id":ident,"name":by_id[ident+"-N"]["name"],"error":repr(exc)})
            for e in ("N","S"):
                for suffix in (".png",".json"):(OUT/(ident+"-"+e+"-draft"+suffix)).unlink(missing_ok=True)
            print(ident,"BLOCKED",repr(exc),flush=True)
    assert len(done)+2*len(unchanged)+2*len(failed)==len(expected)
    (OUT/"report.json").write_text(json.dumps({"completed":done,"unchanged":unchanged,"failed":failed,"expected_editions":len(expected),"visual_review":"pending","production_changed":False},ensure_ascii=False,indent=2)+"\n")
    if done:
        with (OUT/"report.csv").open("w") as f:
            w=csv.DictWriter(f,fieldnames=done[0].keys());w.writeheader();w.writerows(done)
    font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",16)
    # 1:1 edge crop, enlarged uniformly by 2x; use same location before/after.
    for start in range(0,len(done),6):
        group=done[start:start+6];sheet=Image.new("RGB",(1120,len(group)*276),"#eee8df");draw=ImageDraw.Draw(sheet)
        for i,r in enumerate(group):
            old=Image.open(Path("public"+r["original_image"])).convert("RGB")
            new=Image.open(OUT/(r["id"]+"-"+r["edition"]+"-draft.png")).convert("RGB")
            diff=np.max(np.abs(np.asarray(old,dtype=np.int16)-np.asarray(new,dtype=np.int16)),axis=2)
            # Locate the largest changed edge neighborhood, not an arbitrary crop.
            from scipy.ndimage import gaussian_filter
            y,x=np.unravel_index(np.argmax(gaussian_filter((diff>8).astype(np.float32),8)),diff.shape)
            x=max(64,min(SIZE-64,int(x)));y=max(64,min(SIZE-64,int(y)))
            box=(x-64,y-64,x+64,y+64)
            yy=i*276
            draw.text((8,yy+4),f"{r['id']}-{r['edition']} {r['name']}  |  Original → new  |  2x edge crops",font=font,fill="#183d29")
            for j,im in enumerate((old,new)):
                sheet.paste(im.resize((240,240),Image.Resampling.LANCZOS),(8+j*248,yy+28))
                sheet.paste(im.crop(box).resize((240,240),Image.Resampling.NEAREST),(512+j*248,yy+28))
        sheet.save(OUT/f"review-{start//6+1:02d}.jpg",quality=94)
    print("Completed editions",len(done),"Retained editions",2*len(unchanged),"Blocked pairs",len(failed),"Expected",len(expected),flush=True)
    if failed:sys.exit(1)
if __name__=="__main__":main()
