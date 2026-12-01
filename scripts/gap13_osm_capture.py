"""Local physical water-edge capture. No administrative boundary, no artificial closing lines."""
import gzip, hashlib, json, urllib.request, urllib.parse, time
from pathlib import Path
from shapely.geometry import LineString,Polygon,Point
from shapely.ops import polygonize,unary_union
def capture(item, matches, root, area):
    b=item["osm_bbox"]; box=",".join(str(x) for x in b)
    # Include physical river banks for bridged or river islands and lake boundaries.
    query=f'[out:json][timeout:90];(way["natural"="coastline"]({box});way["natural"="water"]({box});way["waterway"="riverbank"]({box});relation["natural"="water"]({box});relation["waterway"="riverbank"]({box}););out geom;'
    if item["id"] in {"000317","000380","000395","000406"}:
        query=f'[out:json][timeout:90];way["natural"="coastline"]({box});out geom;'
    raw=None
    for url in ["https://overpass-api.de/api/interpreter","https://overpass.kumi.systems/api/interpreter","https://overpass.private.coffee/api/interpreter","https://overpass-api.de/api/interpreter"]:
        try:
            request=urllib.request.Request(url+"?"+urllib.parse.urlencode({"data":query}),headers={"User-Agent":"ISLANDS geographic validation / public open data"})
            with urllib.request.urlopen(request,timeout=170) as response:raw=response.read(50_000_001)
            if len(raw)>50_000_000:raise ValueError("OSM capture too large")
            data=json.loads(raw)
            if data.get("remark") or not data.get("elements"):raise ValueError("Incomplete OSM capture")
            break
        except Exception as exc:
            print("OSM capture attempt:",str(exc),flush=True);raw=None;time.sleep(2)
    if raw is None:raise ValueError("Physical OSM coastline capture unavailable")
    lines=[]
    def line(g):
        if g and len(g)>=2:
            coords=[(p["lon"],p["lat"]) for p in g]
            if len(set(coords))>1:lines.append(LineString(coords))
    for el in data["elements"]:
        if el["type"]=="way":line(el.get("geometry"))
        elif el["type"]=="relation":
            for member in el.get("members",[]):
                if member.get("type")=="way":line(member.get("geometry"))
    low,high=item["area_range"]
    polys=[]
    for p in polygonize(unary_union(lines)):
        g=Polygon(p.exterior)
        if g.is_valid and low<area(g)<high and any(g.covers(Point(r["longitude"],r["latitude"])) for r in matches):
            if not any(g.equals(old) for old in polys):polys.append(g)
    if len(polys)!=1:raise ValueError(f"OSM physical polygon match count {len(polys)}")
    chosen=polys[0]
    # Preserve interior mapped water polygons only when entirely enclosed.
    waters=[Polygon(p.exterior) for p in polygonize(unary_union(lines)) if p.is_valid and chosen.contains(p) and area(p)<.2*area(chosen)]
    # Avoid including enclosed land partitions as invented lakes: use tagged closed natural-water ways.
    waters=[]
    for el in data["elements"]:
        tags=el.get("tags",{});geo=el.get("geometry",[])
        if el["type"]=="way" and tags.get("natural")=="water" and len(geo)>3:
            pts=[(p["lon"],p["lat"]) for p in geo]
            if pts[0]==pts[-1]:
                w=Polygon(pts)
                if w.is_valid and chosen.contains(w) and not chosen.boundary.intersects(w.boundary):waters.append(w)
    capture=root/(item["id"]+"-osm.json.gz");capture.write_bytes(gzip.compress(raw,mtime=0))
    r=next(r for r in matches if chosen.covers(Point(r["longitude"],r["latitude"])))
    return r,chosen,waters,dict(coastline_source=url,coastline_feature_type="OpenStreetMap physical coastline and water edges",area_source="OpenStreetMap physical shoreline; geodesic area; approximate",coastline_capture_sha256=hashlib.sha256(raw).hexdigest(),coastline_capture=capture.name,water_sources=["OpenStreetMap mapped enclosed waters"] if waters else [])
