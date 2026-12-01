"""Repair the abnormal east coast by splicing measured source arcs at true
intersections. Keep every other part of the high-resolution ADD ring unchanged.
Try independent coastlines first; fall back to the original GSHHG coastline
only for the affected sector. Never draw a synthetic shoreline or add a bridge.
"""
import json,gzip,hashlib,urllib.request,urllib.parse,subprocess,sys,shutil
from pathlib import Path
from shapely.geometry import shape,mapping,Point,Polygon,LineString
from shapely.ops import unary_union,polygonize,substring,transform
from shapely import set_precision,make_valid
from pyproj import Geod,Transformer
from shapely.geometry.polygon import orient
from PIL import Image,ImageDraw
ROOT=Path("data/collections/missing-13-20261201/review-second")
DEST=Path("data/collections/deception-000400-revision")
PREFIX="000400-deceptionisland"
OLD="bouvet-mineral-gap13-20261201"
PREVIOUS="bouvet-mineral-deception-20261201"
NEW="bouvet-mineral-deception-east-20261201"
c=json.loads((DEST/(PREFIX+".json")).read_text())
add=shape(json.loads((DEST/(PREFIX+"-coastline.geojson")).read_text()))
legacy=shape(json.loads((ROOT/(PREFIX+"-coastline.geojson")).read_text()))
assert c["coastline_points"]==3523
geod=Geod(ellps="WGS84")
def area(g):return abs(geod.geometry_area_perimeter(orient(g,sign=1))[0])/1e6
def overlap(a,b):return a.intersection(b).area/a.union(b).area
projection="+proj=aeqd +lat_0=-62.95 +lon_0=-60.65 +datum=WGS84 +units=m +no_defs"
project=Transformer.from_crs("EPSG:4326",projection,always_xy=True).transform
def load(url,timeout=45):
    req=urllib.request.Request(url,headers={"User-Agent":"ISLANDS geographic validation / public open data"})
    with urllib.request.urlopen(req,timeout=timeout) as response:raw=response.read(30000001)
    assert len(raw)<=30000000
    data=json.loads(raw)
    if "error" in data or data.get("remark"):raise ValueError(str(data.get("error",data.get("remark"))))
    return data,raw
def pieces(g):
    if g.geom_type=="LineString":yield g
    elif hasattr(g,"geoms"):
        for p in g.geoms:yield from pieces(p)
def point_parts(g):
    if g.geom_type=="Point":yield g
    elif hasattr(g,"geoms"):
        for p in g.geoms:yield from point_parts(p)
def longest_arc(line):
    l=transform(project,line).simplify(40,preserve_topology=False)
    return max((Point(a).distance(Point(b)) for a,b in zip(l.coords,list(l.coords)[1:])),default=0)
def arcs(ring,a,b):
    # Both arcs start at the same actual intersection and end at the other.
    s,t=ring.project(a),ring.project(b)
    def forward(x,y):
        if x<=y:return list(substring(ring,x,y).coords)
        return list(substring(ring,x,ring.length).coords)+list(substring(ring,0,y).coords)[1:]
    return [LineString(forward(s,t)),LineString(list(reversed(forward(t,s))))]
def eastern_arc(ring,a,b):
    aa=arcs(ring,a,b)
    # The outer eastern arc is the short arc wholly within this source sector.
    candidates=[l for l in aa if l.bounds[0]>-60.60 and l.bounds[1]>-62.98 and l.bounds[3]<-62.88 and transform(project,l).length<18000]
    assert len(candidates)==1,"No unique eastern shoreline arc"
    return candidates[0],next(l for l in aa if l is not candidates[0])
def splice(other,label):
    assert other.is_valid and 60<area(other)<150 and overlap(other,legacy)>.8
    ar=LineString(add.exterior.coords);br=LineString(other.exterior.coords)
    intersections=list(point_parts(ar.intersection(br)))
    north=[p for p in intersections if -62.913<p.y<-62.887 and p.x> -60.60]
    south=[p for p in intersections if -62.978<p.y<-62.955 and p.x> -60.55]
    # Intersections must bracket the long abnormal segment, not merely a
    # subsegment. Select the most northerly and southerly valid pair.
    for a in sorted(north,key=lambda p:-p.y):
        for b in sorted(south,key=lambda p:abs(p.y+62.965)):
            try:
                east,rest=eastern_arc(ar,a,b);replacement,_=eastern_arc(br,a,b)
                before=longest_arc(east);after=longest_arc(replacement)
                if before<2500 or after>=min(2000,before*.65):continue
                # Start/end coincide to floating-point tolerance; snap only
                # endpoints to the actual intersection, not invented connectors.
                rr=list(replacement.coords);kk=list(rest.coords)
                rr[0]=(a.x,a.y);rr[-1]=(b.x,b.y);kk[0]=(a.x,a.y);kk[-1]=(b.x,b.y)
                g=Polygon(rr+list(reversed(kk))[1:],holes=[list(h.coords) for h in add.interiors])
                if not g.is_valid or not 60<area(g)<150 or overlap(g,add)<.85 or overlap(g,legacy)<.8:continue
                if g.covers(Point(-60.65,-62.96)) or not g.covers(Point(*c["reference"])):continue
                assert len(g.exterior.coords)>444
                print("Verified east correction",label,"straight segment before/after m",before,after,"area",area(g),"intersections",list(a.coords),list(b.coords),flush=True)
                return g,dict(east_source=label,east_intersections=[[a.x,a.y],[b.x,b.y]],longest_east_segment_40m_before_m=before,longest_east_segment_40m_after_m=after,add_overlap=overlap(g,add),legacy_overlap=overlap(g,legacy),method="Measured boundary arcs joined at real intersections; other ADD coastline retained")
            except (AssertionError,ValueError):continue
    raise ValueError("No valid intersection-based repair from "+label)
def full_polygons(lines):
    return [p for p in polygonize(unary_union(lines)) if p.is_valid and 60<area(p)<150 and overlap(p,legacy)>.8]
def lines_from_osm():
    query='[out:json][timeout:35];way["natural"="coastline"](-63.09,-60.87,-62.81,-60.38);out geom;'
    for endpoint in ["https://overpass-api.de/api/interpreter","https://overpass.private.coffee/api/interpreter"]:
        try:
            url=endpoint+"?"+urllib.parse.urlencode({"data":query})
            data,raw=load(url,55)
            lines=[LineString([(p["lon"],p["lat"]) for p in e["geometry"]]) for e in data["elements"] if len(e.get("geometry",[]))>=2]
            for p in full_polygons(lines):
                g,evidence=splice(p,"OpenStreetMap physical coastline")
                (DEST/"east-osm-capture.json.gz").write_bytes(gzip.compress(raw,mtime=0))
                evidence.update(source_url=endpoint,source_sha256=hashlib.sha256(raw).hexdigest())
                return g,evidence
        except Exception as exc:print("OSM east candidate",exc,flush=True)
    raise ValueError("No verified OSM repair")
def lines_from_add():
    service="https://services7.arcgis.com/tPxy1hrFDhJfZ0Mf/ArcGIS/rest/services/High_resolution_vector_polylines_of_the_Antarctic_coastline/FeatureServer"
    meta,_=load(service+"?f=json")
    for layer in meta["layers"]:
        url=service+"/"+str(layer["id"])+"/query?"+urllib.parse.urlencode(dict(where="1=1",geometry="-60.87,-63.09,-60.38,-62.81",geometryType="esriGeometryEnvelope",inSR=4326,outSR=4326,spatialRel="esriSpatialRelIntersects",outFields="*",returnGeometry="true",f="geojson",resultRecordCount=1000))
        data,raw=load(url)
        assert not data.get("exceededTransferLimit") and not data.get("properties",{}).get("exceededTransferLimit")
        lines=[]
        for f in data.get("features",[]):
            if not f.get("geometry"):continue
            surface=str(next((v for k,v in f["properties"].items() if k.lower()=="surface"),"")).lower()
            if "rock coastline" in surface or "ice coastline" in surface:
                lines.extend(pieces(shape(f["geometry"])))
        for p in full_polygons(lines):
            try:
                g,evidence=splice(p,"SCAR ADD independent high-resolution coastline polylines")
                (DEST/"east-add-lines-capture.json.gz").write_bytes(gzip.compress(raw,mtime=0))
                evidence.update(source_url=service,source_sha256=hashlib.sha256(raw).hexdigest())
                return g,evidence
            except ValueError as exc:print(exc,flush=True)
    raise ValueError("No verified independent ADD line repair")
for attempt in (lines_from_add,lines_from_osm):
    try:g,evidence=attempt();break
    except Exception as exc:print("Independent source:",exc,flush=True)
else:
    g,evidence=splice(legacy,"GSHHG 2.3.7 original physical eastern shoreline")
    evidence.update(source_url="https://www.soest.hawaii.edu/wessel/gshhg/",source_sha256=hashlib.sha256((ROOT/(PREFIX+"-coastline.geojson")).read_bytes()).hexdigest())
# Archive previous revision, preserve both raw source captures, and register
# only the corrected preview. Area is explicitly the composite estimate.
shutil.copy2(DEST/(PREFIX+"-coastline.geojson"),DEST/"previous-add-polygon.geojson")
shutil.copy2(DEST/(PREFIX+".json"),DEST/"previous-add-config.json")
c.update(coastline_points=len(g.exterior.coords),area_km2=area(g),area_source="Composite physical shoreline geodesic area; SCAR ADD with measured east arc from "+evidence["east_source"]+"; approximate",coastline_feature_type="SCAR ADD high-resolution physical land polygon with independently sourced eastern arc",east_coast_revision=evidence,attribution="Data from the SCAR Antarctic Digital Database, 2026; "+("GSHHG 2.3.7 / Wessel and Smith, LGPL-3.0-or-later; " if "GSHHG" in evidence["east_source"] else "© OpenStreetMap contributors, ODbL; " if "OpenStreetMap" in evidence["east_source"] else "")+"GeoNames CC BY 4.0; Mapzen elevation tiles",water_count=len(g.interiors),water_sources=["Physical land polygon interior rings"] if g.interiors else [])
(DEST/(PREFIX+"-coastline.geojson")).write_text(json.dumps(mapping(g)))
(DEST/(PREFIX+"-water.geojson")).write_text(json.dumps(mapping(unary_union([Polygon(r) for r in g.interiors]))))
(DEST/"geography-validation.json").write_text(json.dumps([c],ensure_ascii=False,indent=2))
(DEST/(PREFIX+".json")).write_text(json.dumps(c,ensure_ascii=False,indent=2))
(DEST/"east-revision-report.json").write_text(json.dumps(evidence,ensure_ascii=False,indent=2))
subprocess.run([sys.executable,"data/collections/alphabet-000257-000308/rendering/render_african_collection.py","--source",str(DEST),"--cache",sys.argv[1],"--edition-dir",NEW,"--style","bouvet-original","--variable-lighting","--smooth-coast"],check=True)
sheet=Image.new("RGB",(1200,1830),"#ddd8d0");draw=ImageDraw.Draw(sheet)
for i,e in enumerate(("N","S")):
    for j,d in enumerate((OLD,PREVIOUS,NEW)):
        p=Path("public/drafts/000400")/d/("000400-"+e+"-draft.png")
        with Image.open(p) as im:sheet.paste(im.convert("RGB").resize((600,600),Image.Resampling.LANCZOS),(i*600,j*610))
        draw.text((i*600+8,j*610+600),e+" "+["original","ADD revision","east corrected"][j],fill="#28352c")
sheet.save(DEST/"east-before-after.jpg",quality=95)
subprocess.run([sys.executable,"data/collections/alphabet-000257-000308/rendering/register_alphabet_collection.py","--source",str(DEST),"--edition-dir",NEW],check=True)
