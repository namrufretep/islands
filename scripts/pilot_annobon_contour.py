"""Annobón pilot: restore the original 3px SVG stroke at the 85% scale.
Do not alter land silhouette, background, inland water or original assets."""
import json, hashlib, re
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
ID="000064"
ROOT=Path("public/drafts/africa-sources-20261126")
OUT=Path("review-output/annobon-rim")
OUT.mkdir(parents=True,exist_ok=True)
def digest(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def geom(p):
    data=json.loads(p.read_text())
    return shape(data["geometry"] if data.get("type")=="Feature" else data)
def main():
    registry=json.loads(re.search(r"const previewEditions=(.*?);",Path("src/main.js").read_text()).group(1))
    entries=[e for e in registry if e["islandId"]==ID]
    assert len(entries)==2
    reference=Path("public/drafts/000004/000004-N-draft.svg").read_text()
    assert 'stroke="#143d32" stroke-width="3" stroke-linejoin="round"' in reference
    coast_geo=geom(ROOT/"000064-annobon-coastline.geojson")
    water_geo=geom(ROOT/"000064-annobon-water.geojson")
    sheet=Image.new("RGB",(1440,2*550),"#eee8df")
    draw=ImageDraw.Draw(sheet);font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",19)
    report=[]
    for k,e in enumerate(entries):
        direction=e["id"][-1]
        src=Path("public"+e["image"])
        m=json.loads(src.with_suffix(".json").read_text())
        assert digest(src)==m["artwork_sha256"] and m["id"]==ID and m["edition"]==direction
        assert m["orientation_degrees"]==(0 if direction=="N" else 180)
        project=Transformer.from_crs("EPSG:4326",m["projection"],always_xy=True).transform
        coast=transform(project,coast_geo);water=transform(project,water_geo)
        x0,y0,x1,y1=coast.bounds;cx=(x0+x1)/2;cy=(y0+y1)/2;full=m["artwork_meters_per_pixel"]*SIZE
        assert abs(full-max(x1-x0,y1-y0)/.85)<.01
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
        if direction=="S":
            land=land[::-1,::-1].copy();wet=wet[::-1,::-1].copy();coverage=coverage[::-1,::-1].copy()
        protected=distance_transform_edt(~wet)<=2 if wet.any() else wet
        coverage[~land|protected]=0
        # Madagascar uses the first palette color at full opacity. The raster
        # coverage supplies subpixel antialiasing without a gray/black outline.
        color=m["palette"][0]
        original=Image.open(src).convert("RGB")
        result=Image.composite(Image.new("RGB",original.size,color),original,Image.fromarray(coverage))
        a=np.array(original);b=np.array(result);changed=np.any(a!=b,axis=2)
        assert not np.any(changed&~land) and not np.any(changed&protected)
        assert not np.any(changed&(distance_transform_edt(land)>WIDTH+2))
        assert changed.any()
        target=OUT/(ID+"-"+direction+"-contour.png")
        result.save(target,dpi=(300,300),optimize=True)
        stats={"id":ID,"edition":direction,"contour_color":color,"width_px":WIDTH,"opacity":1,"supersample":SS,"changed_pixels":int(changed.sum()),"outside_land_changes":0,"water_changes":0,"original_sha256":digest(src),"new_sha256":digest(target),"visual_review":"pending"}
        report.append(stats)
        (target.with_suffix(".json")).write_text(json.dumps({**m,"artwork_sha256":digest(target),"original_artwork_sha256":digest(src),"contour":stats},indent=2,ensure_ascii=False)+"\n")
        # Paired full view and equal-scale 2x crops of the actual northern coast.
        ys,xs=np.where(changed);idx=np.argmin(ys);x=int(xs[idx]);y=int(ys[idx]);x=max(110,min(SIZE-110,x));y=max(110,min(SIZE-110,y))
        crop=(x-110,y-110,x+110,y+110)
        for j,(im,label) in enumerate([(original,"Original"),(result,"Restored contour")]):
            yy=k*550;xx=j*720
            draw.text((xx+10,yy+8),f"Annobón {direction} · {label}",font=font,fill="#183d29")
            sheet.paste(im.resize((490,490),Image.Resampling.LANCZOS),(xx+4,yy+40))
            sheet.paste(im.crop(crop).resize((216,216),Image.Resampling.NEAREST),(xx+498,yy+40))
            draw.text((xx+498,yy+260),"100% edge crop",font=font,fill="#183d29")
        print(json.dumps(stats),flush=True)
    sheet.save(OUT/"comparison.jpg",quality=95)
    (OUT/"report.json").write_text(json.dumps(report,indent=2)+"\n")
if __name__=="__main__":main()
