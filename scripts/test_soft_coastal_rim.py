"""Two-island pilot: reconstruct the exact original land mask, then soften
the existing raster edge and apply a thin inside rim. Do not publish automatically."""
import json, hashlib, math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter, distance_transform_edt, binary_erosion
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.transform import from_bounds
from shapely.geometry import shape
from shapely.ops import transform as transform_shape

ROOT=Path("data/collections/next-000317-000418/review")
OUT=Path("review-output/soft-rim")
OUT.mkdir(parents=True,exist_ok=True)
SIZE=2048
def rgb(hexcolor):return np.array([int(hexcolor[i:i+2],16) for i in (1,3,5)],dtype=np.float32)
def darkest(palette):
    def lum(c):
        v=rgb(c)/255
        return float(np.dot(np.where(v<=.04045,v/12.92,((v+.055)/1.055)**2.4),[.2126,.7152,.0722]))
    return min(palette,key=lum)
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def canvas_bounds(meta):
    x0,y0,x1,y1=meta["bounds_m"]
    full=meta["artwork_meters_per_pixel"]*SIZE
    assert abs(full-max(x1-x0,y1-y0)/.85)<1e-5
    cx,cy=(x0+x1)/2,(y0+y1)/2
    return cx-full/2,cy-full/2,cx+full/2,cy+full/2
def background(meta):
    # Reproduce the original renderer's background wash; the shadow is small
    # and retained in the original pixels.
    yy,xx=np.mgrid[0:512,0:512]
    lx,ly=meta["lighting"]["horizontal_light_vector"]
    wash=(((xx-255.5)*lx+(yy-255.5)*ly)/(511*math.sqrt(2)))[...,None]*.09
    base=rgb(meta["background"])[None,None,:]
    field=np.clip(base+(255-base)*np.maximum(wash,0)+base*np.minimum(wash,0),0,255).astype("uint8")
    return np.asarray(Image.fromarray(field).resize((SIZE,SIZE),Image.Resampling.BILINEAR),dtype=np.float32)
def pilot(c,e):
    ident=c["id"];path=Path("public/drafts")/ident/"alphabet-chromatic-20261130"/f"{ident}-{e}-draft.png"
    meta=json.loads(path.with_suffix(".json").read_text())
    assert digest(path)==meta["artwork_sha256"]
    assert c["water_count"]==0,"Pilot only: inland water needs separate mask handling"
    geo=shape(json.loads((ROOT/(ident+"-"+c["slug"]+"-coastline.geojson")).read_text()))
    coast=transform_shape(Transformer.from_crs("EPSG:4326",meta["projection"],always_xy=True).transform,geo)
    mask=rasterize([(coast,1)],out_shape=(SIZE,SIZE),transform=from_bounds(*canvas_bounds(meta),SIZE,SIZE),dtype="uint8").astype(bool)
    if e=="S":mask=mask[::-1,::-1].copy()
    base=np.array(Image.open(path).convert("RGB"),dtype=np.float32)
    bg=background(meta)
    contrast=np.linalg.norm(base-bg,axis=2)
    inner=distance_transform_edt(mask);outer=distance_transform_edt(~mask)
    # Independent pixel check: the actual land has strong departures from the
    # reconstructed background; the far outside must be nearly pure background.
    far=outer>60
    assert float(np.percentile(contrast[far],99))<3, "Original background reconstruction mismatch"
    visible=contrast>38
    visible_inside=float((visible & mask).sum()/max(1,visible.sum()))
    assert visible_inside>.995, f"Mask not aligned to visible original: {visible_inside}"
    # Verify the original sharp RGB edge follows the reconstructed mask.
    edge=mask & ~binary_erosion(mask)
    near=gaussian_filter(base,.5)
    gradient=np.sqrt(np.sum(np.gradient(near,axis=0)**2+np.gradient(near,axis=1)**2,axis=2))
    edge_strength=float(np.median(gradient[edge]))
    assert edge_strength>5, f"Original contour not independently confirmed: {edge_strength}"
    # Exact original footprint, with very local antialiasing only. No
    # geographic simplification or extra outline beyond the original land.
    signed=inner-outer
    smooth=gaussian_filter(signed,1.15)
    coverage=np.clip(.5+smooth/2,0,1)
    coverage=np.where(mask,coverage,0)
    width=2.2
    rim=np.clip((width+.5-inner)/width,0,1)*.68
    rim=gaussian_filter(rim*mask,.65)*mask
    # Use the existing original (not a fresh terrain render); shade inside the
    # island only and soften the hard raster edge into the matching background.
    color=rgb(darkest(meta["palette"]))
    shaded=base*(1-rim[...,None])+color*rim[...,None]
    result=np.where(mask[...,None],shaded*coverage[...,None]+bg*(1-coverage[...,None]),base)
    result=np.rint(np.clip(result,0,255)).astype("uint8")
    original=base.astype("uint8")
    changed=np.any(result!=original,axis=2)
    assert not np.any(changed & ~mask)
    assert not np.any(changed & (inner>5))
    assert changed.sum()>0
    target=OUT/(ident+"-"+e+"-draft.png")
    Image.fromarray(result).save(target,dpi=(300,300),optimize=True)
    stats=dict(id=ident,edition=e,original_sha256=digest(path),new_sha256=digest(target),visible_pixels_inside_mask=visible_inside,median_original_edge_gradient=edge_strength,changed_pixels=int(changed.sum()),outside_mask_changes=0,interior_beyond_5px_changes=0,coastal_rim_width_px=width,coastal_rim_color=darkest(meta["palette"]),canvas_bounds_m=canvas_bounds(meta),visual_review="pending")
    print(json.dumps(stats),flush=True)
    return path,target,stats

def main():
    configs={c["id"]:c for c in json.loads((ROOT/"geography-validation.json").read_text())}
    records=[pilot(configs[i],e) for i in ["000318","000319"] for e in ["N","S"]]
    sheet=Image.new("RGB",(1440,4*400),"#eee8dc")
    draw=ImageDraw.Draw(sheet)
    font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",18)
    for k,(old,new,stats) in enumerate(records):
        for j,(p,label) in enumerate([(old,"Original"),(new,"Soft rim pilot")]):
            im=Image.open(p).convert("RGB")
            sheet.paste(im.resize((360,360),Image.Resampling.LANCZOS),(j*360,k*400))
            draw.text((j*360+8,k*400+365),f"{stats['id']} {stats['edition']} · {label}",font=font,fill="#183d29")
            # Full-resolution edge crop chosen from the topmost land vicinity.
            base=np.asarray(im)
            # crop around a high-gradient land edge, using original RGB
            # contrast to locate the island rather than the failed outline.
            if j==0:
                diff=np.linalg.norm(base.astype("float32")-base[0,0].astype("float32"),axis=2)
                ys,xs=np.where(diff>65)
                mid=int(np.median(xs));near=np.abs(xs-mid)<100
                y=int(ys[near].min()) if near.any() else int(ys.min())
                x=int(xs[near][np.argmin(ys[near])]) if near.any() else int(xs[ys.argmin()])
                x=max(180,min(1868,x));y=max(180,min(1868,y))
            crop=im.crop((x-180,y-180,x+180,y+180))
            sheet.paste(crop,(720+j*360,k*400))
            draw.text((728+j*360,k*400+365),label+" · 100% crop",font=font,fill="#183d29")
    sheet.save(OUT/"comparison.jpg",quality=92)
    (OUT/"report.json").write_text(json.dumps([r[2] for r in records],indent=2)+"\n")
if __name__=="__main__":main()
