"""Capture a high-detail physical land outline for Deception Island from SCAR ADD.
Retain existing colors and IDs; verify the new coastline against previous physical shape.
"""
import json,urllib.parse,urllib.request,hashlib,gzip,subprocess,sys
from pathlib import Path
from shapely.geometry import shape, mapping, Point, Polygon
from shapely.ops import unary_union,transform
from shapely import make_valid
from pyproj import Transformer,Geod
from shapely.geometry.polygon import orient
from PIL import Image
ROOT=Path("data/collections/missing-13-20261201/review-second")
DEST=Path("data/collections/deception-000400-revision")
DEST.mkdir(parents=True,exist_ok=True)
PREFIX="000400-deceptionisland"
c=json.loads((ROOT/(PREFIX+".json")).read_text())
old=shape(json.loads((ROOT/(PREFIX+"-coastline.geojson")).read_text()))
SERVICE="https://services7.arcgis.com/tPxy1hrFDhJfZ0Mf/arcgis/rest/services/High_resolution_vector_polygons_of_the_Antarctic_coastline/FeatureServer"
def load(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"ISLANDS geographic validation / public open data"}),timeout=120) as r:
        raw=r.read(80000001)
    assert len(raw)<=80000000
    obj=json.loads(raw)
    if "error" in obj:raise ValueError(obj["error"])
    return obj,raw
service,_=load(SERVICE+"?f=json")
layers=service["layers"]
print("ADD layers",layers,flush=True)
features=[];captures=[]
for layer in layers:
    url=SERVICE+"/"+str(layer["id"])
    detail,_=load(url+"?f=json")
    print("Layer",layer["name"],"fields",[(x["name"],x.get("alias")) for x in detail.get("fields",[])],flush=True)
    params=dict(where="1=1",geometry="-60.85,-63.08,-60.40,-62.82",geometryType="esriGeometryEnvelope",inSR=4326,outSR=4326,spatialRel="esriSpatialRelIntersects",outFields="*",returnGeometry="true",f="geojson",resultRecordCount=1000)
    data,raw=load(url+"/query?"+urllib.parse.urlencode(params))
    assert not data.get("exceededTransferLimit") and not data.get("properties",{}).get("exceededTransferLimit")
    captures.append(data)
    for f in data.get("features",[]):
        props=f["properties"]
        surface=next((v for k,v in props.items() if k.lower()=="surface"),None)
        print("Feature surface",surface,flush=True)
        if str(surface).strip().lower()=="land" and f.get("geometry"):
            features.append(make_valid(shape(f["geometry"])))
assert features,"No ADD land features; don't substitute ice shelf polygons"
geod=Geod(ellps="WGS84")
def area(g):return abs(geod.geometry_area_perimeter(orient(g,sign=1))[0])/1e6
def parts(g):
    if g.geom_type=="Polygon":yield g
    elif hasattr(g,"geoms"):
        for p in g.geoms:yield from parts(p)
merged=unary_union(features)
options=[]
for g in parts(merged):
    if not g.is_valid:continue
    ar=area(g)
    if not 60<ar<150:continue
    overlap=g.intersection(old).area/max(1e-12,g.union(old).area)
    print("Candidate",ar,len(g.exterior.coords),overlap,g.bounds,flush=True)
    if overlap>.8 and g.covers(Point(*c["reference"])):options.append(g)
assert len(options)==1,"Ambiguous or incomplete ADD coastline"
g=options[0]
assert len(g.exterior.coords)>len(old.exterior.coords)*1.25,"No meaningful improvement in source detail"
# The caldera remains open: physical inner bay must not be filled by smoothing.
assert not g.covers(Point(-60.65,-62.96)), "Port Foster bay incorrectly filled"
raw=json.dumps(captures,separators=(",",":")).encode()
(DEST/"add-capture.json.gz").write_bytes(gzip.compress(raw,mtime=0))
c.update(coastline_source=SERVICE,coastline_feature_type="SCAR Antarctic Digital Database high resolution land polygon",coastline_points=len(g.exterior.coords),area_km2=area(g),area_source="SCAR ADD physical land polygon; geodesic area, approximate",coastline_capture_sha256=hashlib.sha256(raw).hexdigest(),coastline_capture="add-capture.json.gz",attribution="Data from the SCAR Antarctic Digital Database, 2026; GeoNames CC BY 4.0; Mapzen elevation tiles",water_count=len(g.interiors),water_sources=["SCAR ADD land polygon interior rings"] if g.interiors else [])
c.pop("gshhg_area_km2",None);c.pop("gshhg_overlap_fraction",None)
(DEST/(PREFIX+"-coastline.geojson")).write_text(json.dumps(mapping(g)))
(DEST/(PREFIX+"-water.geojson")).write_text(json.dumps(mapping(unary_union([Polygon(r) for r in g.interiors]))))
(DEST/"geography-validation.json").write_text(json.dumps([c],ensure_ascii=False,indent=2))
(DEST/(PREFIX+".json")).write_text(json.dumps(c,ensure_ascii=False,indent=2))
subprocess.run([sys.executable,"data/collections/alphabet-000257-000308/rendering/render_african_collection.py","--source",str(DEST),"--cache",sys.argv[1],"--edition-dir","bouvet-mineral-deception-20261201","--style","bouvet-original","--variable-lighting","--smooth-coast"],check=True)
from PIL import ImageDraw
sheet=Image.new("RGB",(1200,1200),"#ddd8d0")
draw=ImageDraw.Draw(sheet)
for i,e in enumerate(("N","S")):
    for j,d in enumerate(("bouvet-mineral-gap13-20261201","bouvet-mineral-deception-20261201")):
        p=Path("public/drafts/000400")/d/("000400-"+e+"-draft.png")
        with Image.open(p) as im:sheet.paste(im.convert("RGB").resize((600,575),Image.Resampling.LANCZOS),(i*600,j*600))
        draw.text((i*600+8,j*600+578),e+" "+("before" if j==0 else "revised"),fill="#28352c")
sheet.save(DEST/"before-after.jpg",quality=95)
# Register revised images while keeping the original artwork files and exact identity.
subprocess.run([sys.executable,"data/collections/alphabet-000257-000308/rendering/register_alphabet_collection.py","--source",str(DEST),"--edition-dir","bouvet-mineral-deception-20261201"],check=True)
print("Revised Deception Island pair: ",c["coastline_points"],"shoreline points",flush=True)
