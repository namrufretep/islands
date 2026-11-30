"""Read-only coastline screening of registered draft editions 101–316.
Numerical findings are triage signals, not visual approval. No artwork changes."""
import argparse,csv,hashlib,json,re
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFont
from scipy.ndimage import distance_transform_edt,gaussian_filter,binary_erosion
from rasterio.features import rasterize
from rasterio.transform import from_bounds
from shapely.geometry import shape
from shapely.ops import transform
from pyproj import Transformer
SIZE=2048
def rgb(c):return np.array([int(c[i:i+2],16) for i in (1,3,5)],dtype=np.float32)
def lum(a):
    v=a/255
    return np.sum(np.where(v<=.04045,v/12.92,((v+.055)/1.055)**2.4)*[.2126,.7152,.0722],axis=-1)
def read_geometry(p):
    g=json.loads(p.read_text())
    return shape(g["geometry"] if g.get("type")=="Feature" else g)
def audit(e,source):
    p=Path("public"+e["image"])
    m=json.loads(p.with_suffix(".json").read_text())
    assert m["id"]==e["islandId"] and m["edition"]==e["id"].split("-")[-1]
    assert hashlib.sha256(p.read_bytes()).hexdigest()==m["artwork_sha256"]
    assert m["canvas_px"]==SIZE
    geo=read_geometry(source)
    coast=transform(Transformer.from_crs("EPSG:4326",m["projection"],always_xy=True).transform,geo)
    x0,y0,x1,y1=coast.bounds
    full=m["artwork_meters_per_pixel"]*SIZE;cx=(x0+x1)/2;cy=(y0+y1)/2
    assert abs(full-max(x1-x0,y1-y0)/.85)<max(0.01,full*.0001),"Canvas geometry mismatch"
    bounds=(cx-full/2,cy-full/2,cx+full/2,cy+full/2)
    tx=from_bounds(*bounds,SIZE,SIZE)
    mask=rasterize([(coast,1)],out_shape=(SIZE,SIZE),transform=tx,dtype="uint8").astype(bool)
    # Water masks are independent; only the outer land edge is screened here.
    waterpath=source.with_name(source.name.replace("-coastline.geojson","-water.geojson"))
    water=np.zeros_like(mask)
    if waterpath.exists():
        w=read_geometry(waterpath)
        if not w.is_empty:
            w=transform(Transformer.from_crs("EPSG:4326",m["projection"],always_xy=True).transform,w)
            water=rasterize([(w,1)],out_shape=(SIZE,SIZE),transform=tx,dtype="uint8").astype(bool)
    if m["edition"]=="S":mask=mask[::-1,::-1].copy();water=water[::-1,::-1].copy()
    assert mask.any()
    with Image.open(p) as im: a=np.array(im.convert("RGB"),dtype=np.float32)
    assert a.shape==(SIZE,SIZE,3)
    inward=distance_transform_edt(mask);outward=distance_transform_edt(~mask)
    protected=distance_transform_edt(~water)<=4 if water.any() else water
    # Compare measured RGB edge to geographic edge, ignoring water.
    g=np.sqrt(np.sum(np.gradient(a,axis=0)**2+np.gradient(a,axis=1)**2,axis=2))
    edge=mask&~binary_erosion(mask)&~protected
    band=((inward<=4)&mask | (outward<=4)&~mask)&~protected
    remote=(outward>35)&~protected
    assert edge.any()
    edge_strength=float(np.median(g[edge]))
    far_edge=float((g[remote]>35).sum()/max(1,remote.sum()))
    # High-frequency shape roughness: deviations from a locally rounded mask.
    rounded=gaussian_filter(mask.astype(np.float32),4)>=.5
    boundary_pixels=max(1,int(edge.sum()))
    rounding_disagreement=float(np.count_nonzero(mask!=rounded)/boundary_pixels)
    # Axis-aligned segments in the source polygon are a data-quality cue.
    def segments(g):
        if g.geom_type=="Polygon":
            a=np.array(g.exterior.coords);return [np.diff(a,axis=0)]
        return [v for part in g.geoms for v in segments(part)]
    seg=np.concatenate(segments(coast));length=np.linalg.norm(seg,axis=1)
    axis=float(length[np.min(np.abs(seg),axis=1)<=length*.025].sum()/max(1,length.sum()))
    # Boundary color similarity is heuristic: dark relief can mimic a rim.
    palette=rgb(min(m["palette"],key=lambda c:lum(rgb(c))))
    near_dark=np.linalg.norm(a[edge]-palette,axis=1)
    rim_similarity=float(np.mean(near_dark<=25))
    notes=[]
    if rounding_disagreement>.65:notes.append("rough silhouette")
    if axis>.42:notes.append("axis-aligned source segments")
    if far_edge>.0005:notes.append("strong edges outside expected shore")
    if rim_similarity<.12:notes.append("dark rim not evident")
    if m.get("water_count",0):notes.append("water detail review")
    # Two repeatable crop locations: strongest local departure from rounding,
    # and a distinct edge point. Actual artwork, never a reconstructed image.
    ys,xs=np.where(edge)
    rough=gaussian_filter((mask!=rounded).astype(np.float32),10)
    k=int(np.argmax(rough[ys,xs]));point=(int(xs[k]),int(ys[k]))
    j=int(np.argmax((xs-point[0])**2+(ys-point[1])**2))
    points=[point,(int(xs[j]),int(ys[j]))]
    result=dict(id=e["id"],name=e["name"],collection=e.get("collection",""),version=m.get("art_version",""),image=e["image"],source=str(source),edge_gradient=round(edge_strength,3),outside_edge_fraction=round(far_edge,7),rounding_disagreement_px_per_edge=round(rounding_disagreement,3),axis_aligned_source_length_fraction=round(axis,3),dark_rim_similarity=round(rim_similarity,3),water_count=m.get("water_count",0),flags=notes,visual_status="pending")
    return result,Image.fromarray(a.astype("uint8")),points
def main():
    p=argparse.ArgumentParser();p.add_argument("--start",type=int,required=True);p.add_argument("--end",type=int,required=True);args=p.parse_args()
    assert 101<=args.start<=args.end<=316
    out=Path("review-output/coast-audit")/f"{args.start:03d}-{args.end:03d}";out.mkdir(parents=True,exist_ok=True)
    ed=json.loads(re.search(r"const previewEditions=(.*?);",Path("src/main.js").read_text()).group(1))
    entries=[e for e in ed if args.start<=int(e["islandId"])<=args.end]
    assert len(entries)==2*(args.end-args.start+1)
    files={}
    for f in Path("data/collections").glob("*/[0-9]*-coastline.geojson"):
        files.setdefault(f.name[:6],[]).append(f)
    font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",16)
    records=[];errors=[];sheet=None;row=0;page=0
    def flush():
        nonlocal sheet,row,page
        if sheet is not None:
            page+=1;sheet.crop((0,0,1080,row*276)).save(out/f"details-{page:02d}.jpg",quality=94)
        sheet=None;row=0
    for e in entries:
        try:
            candidates=files.get(e["islandId"],[])
            assert len(candidates)==1,f"Expected one archived coastline, found {len(candidates)}"
            r,im,points=audit(e,candidates[0]);records.append(r)
            if sheet is None:sheet=Image.new("RGB",(1080,6*276),"#eee8df")
            draw=ImageDraw.Draw(sheet);y=row*276
            thumb=im.resize((240,240),Image.Resampling.LANCZOS)
            sheet.paste(thumb,(8,y+26))
            for j,(x,yy) in enumerate(points):
                box=(max(0,min(SIZE-160,x-80)),max(0,min(SIZE-160,yy-80)))
                crop=im.crop((box[0],box[1],box[0]+160,box[1]+160)).resize((320,240),Image.Resampling.NEAREST)
                sheet.paste(crop,(266+j*400,y+26))
                draw.rectangle((8+box[0]*240/SIZE,y+26+box[1]*240/SIZE,8+(box[0]+160)*240/SIZE,y+26+(box[1]+160)*240/SIZE),outline="#ff5234",width=2)
            draw.text((8,y+4),e["id"]+"  "+e["name"]+"  |  "+"; ".join(r["flags"]),font=font,fill="#183d29")
            row+=1
            if row==6:flush()
            print(e["id"],"screened",r["flags"],flush=True)
        except Exception as exc:
            errors.append({"id":e["id"],"name":e["name"],"error":repr(exc)});print(e["id"],"BLOCKED",repr(exc),flush=True)
    flush()
    (out/"report.json").write_text(json.dumps({"screened":records,"blocked":errors,"visual_review":"pending","scope":[args.start,args.end]},ensure_ascii=False,indent=2)+"\n")
    if records:
        with (out/"report.csv").open("w") as f:
            w=csv.DictWriter(f,fieldnames=records[0].keys());w.writeheader();w.writerows(records)
    print("Screened",len(records),"Blocked",len(errors),"Expected",len(entries),flush=True)
    if errors:raise SystemExit(1)
if __name__=="__main__":main()
