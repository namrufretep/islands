"""Improve Ven's low-resolution source coastline. Preserve ID, colors and all other previews."""
import json,sys,hashlib,subprocess,gzip,urllib.request,urllib.parse,xml.etree.ElementTree as ET
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw
from shapely.geometry import shape, mapping, Point, Polygon, LineString
from shapely.ops import polygonize,unary_union,transform
from shapely.geometry.polygon import orient
from pyproj import Geod,Transformer
from scipy.ndimage import distance_transform_edt
from rasterio.features import rasterize
from rasterio.transform import from_bounds
PIPE=Path("data/collections/alphabet-000257-000308/rendering")
sys.path.insert(0,str(PIPE.resolve()))
from coastal_mask import smooth_coast,darkest
ROOT=Path("data/collections/next-000445-000474/review")
PREFIX="000448-ven"
OLD="bouvet-mineral-composed-20261201"
NEW="bouvet-mineral-composed-ven-20261201"
DEST=ROOT/"ven-revision";DEST.mkdir(exist_ok=True)
c=json.loads((ROOT/(PREFIX+".json")).read_text())
old=shape(json.loads((ROOT/(PREFIX+"-coastline.geojson")).read_text()))
ref=Point(*c["reference"])
geod=Geod(ellps="WGS84")
def area(g):return abs(geod.geometry_area_perimeter(orient(g,sign=1))[0])/1e6
def choose(lines):
    candidates=[]
    for p in polygonize(unary_union(lines)):
        g=Polygon(p.exterior)
        if g.is_valid and g.covers(ref) and 5<area(g)<10 and g.intersection(old).area/g.union(old).area>.88 and len(g.exterior.coords)>130:candidates.append(g)
    assert len(candidates)==1, "No unique high-detail Ven physical coastline"
    return candidates[0]
def fetch(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"ISLANDS geographic validation / public open data"}),timeout=90) as r:raw=r.read(30000001)
    assert len(raw)<=30000000
    return raw
query='[out:json][timeout:60];way["natural"="coastline"](55.87,12.62,55.95,12.77);out geom;'
sources=["https://overpass-api.de/api/interpreter?"+urllib.parse.urlencode({"data":query}),"https://overpass.private.coffee/api/interpreter?"+urllib.parse.urlencode({"data":query}),"https://api.openstreetmap.org/api/0.6/map?bbox=12.62,55.87,12.77,55.95"]
for url in sources:
    try:
        raw=fetch(url)
        if "api/0.6/map" in url:
            xml=ET.fromstring(raw);nodes={n.attrib["id"]:(float(n.attrib["lon"]),float(n.attrib["lat"])) for n in xml.findall("node")}
            lines=[LineString([nodes[n.attrib["ref"]] for n in w.findall("nd")]) for w in xml.findall("way") if any(t.attrib.get("k")=="natural" and t.attrib.get("v")=="coastline" for t in w.findall("tag")) and len(w.findall("nd"))>=2 and all(n.attrib["ref"] in nodes for n in w.findall("nd"))]
        else:
            data=json.loads(raw);assert not data.get("remark")
            lines=[LineString([(p["lon"],p["lat"]) for p in e["geometry"]]) for e in data["elements"] if len(e.get("geometry",[]))>=2]
        g=choose(lines)
        break
    except Exception as exc:print("Ven source:",exc,flush=True)
else:raise RuntimeError("No verified higher-resolution coastline")
lon,lat=c["reference"]
crs=f"+proj=aeqd +lat_0={lat} +lon_0={lon} +datum=WGS84 +units=m +no_defs"
project=Transformer.from_crs("EPSG:4326",crs,always_xy=True).transform
coast=transform(project,g);x0,y0,x1,y1=coast.bounds;extent=max(x1-x0,y1-y0);full=extent/.85;cx=(x0+x1)/2;cy=(y0+y1)/2
line=LineString(coast.exterior.coords).simplify(extent/350,preserve_topology=False)
coords=list(line.coords);fraction=max(Point(a).distance(Point(b)) for a,b in zip(coords,coords[1:]))/extent
assert fraction<.18,"Long straight run remains in higher-detail source"
print("Ven: source points",len(g.exterior.coords),"straight fraction",fraction,"area",area(g),flush=True)
(DEST/"osm-capture.gz").write_bytes(gzip.compress(raw,mtime=0))
c.update(coastline_source=url,coastline_feature_type="OpenStreetMap physical coastline",area_km2=area(g),area_source="OpenStreetMap physical shoreline; geodesic area; approximate",coastline_points=len(g.exterior.coords),coastline_capture="ven-revision/osm-capture.gz",coastline_capture_sha256=hashlib.sha256(raw).hexdigest(),coastline_revision="Higher-detail physical shoreline replacing coarse 65-point source")
c.pop("gshhg_area_km2",None);c.pop("gshhg_overlap_fraction",None)
(DEST/(PREFIX+"-coastline.geojson")).write_text(json.dumps(mapping(g)))
(DEST/(PREFIX+"-water.geojson")).write_text((ROOT/(PREFIX+"-water.geojson")).read_text())
(DEST/(PREFIX+".json")).write_text(json.dumps(c,ensure_ascii=False,indent=2))
(DEST/"geography-validation.json").write_text(json.dumps([c],ensure_ascii=False,indent=2))
subprocess.run([sys.executable,str(PIPE/"render_african_collection.py"),"--source",str(DEST),"--cache",sys.argv[1],"--edition-dir",NEW,"--style","bouvet-original","--variable-lighting","--smooth-coast"],check=True)
bounds=(cx-full/2,cy-full/2,cx+full/2,cy+full/2)
alpha=np.asarray(smooth_coast(coast,bounds),dtype=np.uint8);d=distance_transform_edt(alpha>=128)
core=(alpha==255)&(d>=1)&(d<=2.9)
sheet=Image.new("RGB",(1200,1220),"#ddd8d0");draw=ImageDraw.Draw(sheet)
for i,e in enumerate(("N","S")):
    p=Path("public/drafts/000448")/NEW/("000448-"+e+"-draft.png")
    m=json.loads(p.with_suffix(".json").read_text())
    with Image.open(p) as im:
        assert im.size==(2048,2048) and all(abs(v-300)<.1 for v in im.info["dpi"])
        pixels=np.asarray(im.convert("RGB"))
    mask=core if e=="N" else np.rot90(core,2)
    assert m["coastal_rim_color"]==darkest(m["palette"]) and m["coastal_rim_width_px"]==3.4
    color=np.array([int(m["coastal_rim_color"][j:j+2],16) for j in (1,3,5)])
    count=int(mask.sum());exact=int(np.count_nonzero(np.all(pixels[mask]==color,axis=1)))
    assert count>100 and exact/count>.99
    m["coastal_rim_pixel_verification"]=dict(core_pixels=count,matching_darkest_colour_pixels=exact,match_fraction=exact/count)
    assert m["artwork_sha256"]==hashlib.sha256(p.read_bytes()).hexdigest()
    p.with_suffix(".json").write_text(json.dumps(m,ensure_ascii=False,indent=2))
    for j,directory in enumerate((OLD,NEW)):
        with Image.open(Path("public/drafts/000448")/directory/p.name) as im:sheet.paste(im.convert("RGB").resize((600,600),Image.Resampling.LANCZOS),(i*600,j*610))
        draw.text((i*600+8,j*610+600),e+" "+["old","corrected"][j],fill="#28352c")
sheet.save(DEST/"before-after.jpg",quality=95)
for suffix in (".json","-coastline.geojson"):
    (DEST/("previous"+suffix)).write_bytes((ROOT/(PREFIX+suffix)).read_bytes())
    (ROOT/(PREFIX+suffix)).write_bytes((DEST/(PREFIX+suffix)).read_bytes())
manifest=ROOT/"geography-validation.json"
allc=json.loads(manifest.read_text());manifest.write_text(json.dumps([c if x["id"]==c["id"] else x for x in allc],ensure_ascii=False,indent=2)+"\n")
report=ROOT/"coast-quality-review.json";records=json.loads(report.read_text())
for r in records:
    if r["id"]==c["id"]:r.update(max_straight_fraction=round(fraction,4),review_flag=False,coastline_points=c["coastline_points"],revision="verified physical source")
report.write_text(json.dumps(records,ensure_ascii=False,indent=2)+"\n")
subprocess.run([sys.executable,str(PIPE/"register_alphabet_collection.py"),"--source",str(DEST),"--edition-dir",NEW],check=True)
# Replace Ven thumbnails in the first contact sheet with the actual revised artwork.
with Image.open(ROOT/"review-01.jpg") as im:review=im.convert("RGB")
for j,e in enumerate(("N","S")):
    with Image.open(Path("public/drafts/000448")/NEW/("000448-"+e+"-draft.png")) as im:review.paste(im.convert("RGB").resize((252,252),Image.Resampling.LANCZOS),((6+j)*252,0))
review.save(ROOT/"review-01.jpg",quality=94)
