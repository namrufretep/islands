"""Versioned coast-only review of the recent 89 draft pairs.
Original files, geography, metadata and app registry are not modified.
The pilot algorithm keeps every original pixel beyond the 8px coastal zone.
"""
import json, hashlib, math, sys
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
ROOT=Path("data/collections/next-000317-000418/review")
OUT=Path("review-output/organic-coasts")
OUT.mkdir(parents=True,exist_ok=True)
SIZE=2048
def rgb(c):return np.array([int(c[i:i+2],16) for i in (1,3,5)],dtype=np.float32)
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def render(c,e,coast,water):
    ident=c["id"];src=Path("public/drafts")/ident/"alphabet-chromatic-20261130"/f"{ident}-{e}-draft.png"
    m=json.loads(src.with_suffix(".json").read_text());assert digest(src)==m["artwork_sha256"]
    x0,y0,x1,y1=m["bounds_m"];cx=(x0+x1)/2;cy=(y0+y1)/2;full=m["artwork_meters_per_pixel"]*SIZE
    assert abs(full-max(x1-x0,y1-y0)/.85)<1e-4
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
    yy,xx=np.mgrid[0:512,0:512];lx,ly=m["lighting"]["horizontal_light_vector"]
    wash=(((xx-255.5)*lx+(yy-255.5)*ly)/(511*math.sqrt(2)))[...,None]*.09
    b=rgb(m["background"])[None,None,:]
    field=np.clip(b+(255-b)*np.maximum(wash,0)+b*np.minimum(wash,0),0,255).astype("uint8")
    canvas=Image.fromarray(field).resize((SIZE,SIZE),Image.Resampling.BILINEAR).convert("RGBA")
    shadow=Image.new("RGBA",canvas.size,tuple(np.maximum(rgb(m["background"])*.36,8).astype("uint8"))+(0,))
    shadow.putalpha(alpha.filter(ImageFilter.GaussianBlur(15)).point(lambda x:round(x*m["shadow_opacity"])))
    canvas.alpha_composite(shadow,dest=tuple(m["lighting"]["shadow_offset_px"]))
    art=art.convert("RGBA");art.putalpha(alpha);canvas.alpha_composite(art)
    out=np.array(canvas.convert("RGB"));keep=(dist>8)|protected;out[keep]=base[keep]
    assert np.array_equal(out[keep],base[keep])
    assert np.array_equal(out[water_pixels],base[water_pixels])
    target=OUT/f"{ident}-{e}-draft.png";Image.fromarray(out).save(target,dpi=(300,300),optimize=True)
    new_meta={**m,"artwork_sha256":digest(target),"original_artwork_sha256":m["artwork_sha256"],"smooth_coast":True,"coastal_mask_supersample":4,"coastal_rounding_max_px":6,"coastal_rim_width_px":1.8,"coastal_rim_color":darkest(m["palette"]),"visual_review":"pending"}
    target.with_suffix(".json").write_text(json.dumps(new_meta,ensure_ascii=False,indent=2)+"\n")
    return {"id":ident,"name":m["name"],"edition":e,"area_change_percent":area,"protected_water_pixels":int(water_pixels.sum()),"outside_band_changed_pixels":0,"sha256":digest(target)}
def main():
    configs=json.loads((ROOT/"geography-validation.json").read_text());assert len(configs)==89
    done=[];failed=[]
    for c in configs:
        try:
            prefix=c["id"]+"-"+c["slug"];src=ROOT/(prefix+"-coastline.geojson")
            geo=shape(json.loads(src.read_text()));water=shape(json.loads((ROOT/(prefix+"-water.geojson")).read_text()))
            m=json.loads((Path("public/drafts")/c["id"]/"alphabet-chromatic-20261130"/(c["id"]+"-N-draft.json")).read_text())
            project=Transformer.from_crs("EPSG:4326",m["projection"],always_xy=True).transform
            coast=transform(project,geo);water=transform(project,water)
            pair=[render(c,e,coast,water) for e in ("N","S")]
            done.extend(pair);print(c["id"],c["name"],"verified pair",flush=True)
        except Exception as exc:
            failed.append({"id":c["id"],"name":c["name"],"error":repr(exc)})
            for e in ("N","S"):
                for suffix in (".png",".json"):(OUT/(c["id"]+"-"+e+"-draft"+suffix)).unlink(missing_ok=True)
            print(c["id"],"BLOCKED",repr(exc),flush=True)
    (OUT/"report.json").write_text(json.dumps({"completed":done,"failed":failed,"visual_review":"pending","production_changed":False},ensure_ascii=False,indent=2)+"\n")
    font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",15)
    for start in range(0,len(done),24):
        group=done[start:start+24];sheet=Image.new("RGB",(6*220,((len(group)+5)//6)*250),"#eee8df");draw=ImageDraw.Draw(sheet)
        for i,r in enumerate(group):
            x=i%6*220;y=i//6*250
            with Image.open(OUT/(r["id"]+"-"+r["edition"]+"-draft.png")) as im:sheet.paste(im.resize((220,220),Image.Resampling.LANCZOS),(x,y))
            draw.text((x+4,y+223),(r["id"]+" "+r["edition"]+" "+r["name"])[:26],font=font,fill="#183d29")
        sheet.save(OUT/f"review-{start//24+1:02d}.jpg",quality=92)
    print("Completed editions",len(done),"Blocked pairs",len(failed),flush=True)
    if failed:sys.exit(1)
if __name__=="__main__":main()
