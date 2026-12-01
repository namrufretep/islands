"""Final gap recovery with regional physical data and Canadian named island geometry.
No hand-drawn boundary, no political polygons. Preserve evidence and validate area,
independent reference and the original GeoNames location.
"""
import json,gzip,hashlib,urllib.request,os
from pathlib import Path
from shapely.geometry import shape,Point,Polygon,LineString
from shapely.ops import polygonize,unary_union
from gap13_osm_capture import capture as overpass_capture
def get(url,limit=80000000):
    req=urllib.request.Request(url,headers={"User-Agent":"ISLANDS geographic validation / public open data","Accept":"application/json, application/geo+json, */*"})
    with urllib.request.urlopen(req,timeout=140) as r:data=r.read(limit+1)
    if len(data)>limit:raise ValueError("Source exceeds bounded capture size")
    return data
def polygons(obj):
    if isinstance(obj,dict):
        if obj.get("type") in ("Polygon","MultiPolygon") and "coordinates" in obj:
            g=shape(obj)
            for p in ([g] if g.geom_type=="Polygon" else g.geoms):yield p
        else:
            for v in obj.values():yield from polygons(v)
    elif isinstance(obj,list):
        for v in obj:yield from polygons(v)
def choose(polys,item,matches,area):
    low,high=item["area_range"];out=[]
    for p in polys:
        g=Polygon(p.exterior)
        if not g.is_valid or not low<area(g)<high:continue
        if not any(g.covers(Point(r["longitude"],r["latitude"])) for r in matches):continue
        if item.get("independent_reference") and not g.covers(Point(*item["independent_reference"])):continue
        if not any(g.equals(old) for old in out):out.append(g)
    if len(out)!=1:raise ValueError(f"Physical polygon candidates: {len(out)}")
    return out[0]
def capture(item,matches,root,area):
    ident=item["id"]
    if ident=="000380":
        try:
            import osmium
            url="https://download.geofabrik.de/europe/france/guadeloupe-latest.osm.pbf"
            raw=get(url);p=root/"guadeloupe.osm.pbf";p.write_bytes(raw)
            class Coast(osmium.SimpleHandler):
                def __init__(self):
                    super().__init__();self.lines=[];self.water=[];self.ids=[]
                def way(self,w):
                    if w.tags.get("natural") not in ("coastline","water") and w.tags.get("waterway")!="riverbank":return
                    if not all(n.location.valid() for n in w.nodes):return
                    pts=[(n.lon,n.lat) for n in w.nodes]
                    if len(set(pts))<2:return
                    if w.tags.get("natural")=="coastline":self.lines.append(LineString(pts));self.ids.append(w.id)
                    else:
                        self.water.append(LineString(pts));self.ids.append(w.id)
            h=Coast();h.apply_file(str(p),locations=True)
            try:g=choose(polygonize(unary_union(h.lines)),item,matches,area)
            except ValueError:g=choose(polygonize(unary_union(h.lines+h.water)),item,matches,area)
            waters=[]
            for l in h.water:
                if l.is_ring:
                    w=Polygon(l)
                    if w.is_valid and g.contains(w) and not g.boundary.intersects(w.boundary):waters.append(w)
            p.unlink()
            source=root/(ident+"-source.json.gz")
            source.write_bytes(gzip.compress(json.dumps({"url":url,"pbf_sha256":hashlib.sha256(raw).hexdigest(),"way_ids":h.ids,"coastline":g.__geo_interface__}).encode(),mtime=0))
            r=next(r for r in matches if g.covers(Point(r["longitude"],r["latitude"])))
            return r,g,waters,dict(coastline_source=url,coastline_feature_type="OpenStreetMap physical coastline and water edges via Geofabrik regional extract",area_source="OpenStreetMap physical shoreline; approximate geodesic area",coastline_capture=source.name,coastline_capture_sha256=hashlib.sha256(raw).hexdigest(),water_sources=["OpenStreetMap enclosed water ways"] if waters else [])
        except Exception as exc:print("Regional OSM capture:",exc,flush=True)
    if ident=="000416":
        urls=["https://geogratis.gc.ca/services/geoname/en/geonames/FDEQW.geojson?expand=feature","https://geogratis.gc.ca/services/geoname/en/geonames/FDEQW.json?expand=feature","https://geogratis.gc.ca/services/geoname/en/features/0c563371849c20c38816f7684a2b244d.geojson"]
        for url in urls:
            try:
                raw=get(url,20000000);obj=json.loads(raw)
                g=choose(polygons(obj),item,matches,area)
                # The Canadian gazetteer explicitly identifies this as a named
                # natural island polygon, not an administrative division.
                source=root/(ident+"-source.json.gz");source.write_bytes(gzip.compress(raw,mtime=0))
                r=next(r for r in matches if g.covers(Point(r["longitude"],r["latitude"])))
                return r,g,[],dict(coastline_source=url,coastline_feature_type="Natural Resources Canada CGNDB named natural island polygon FDEQW",area_source="Canadian geographical names natural island geometry; approximate; source scale 1:2,000,000",coastline_capture=source.name,coastline_capture_sha256=hashlib.sha256(raw).hexdigest(),water_sources=[],attribution="Natural Resources Canada / Ontario Ministry of Natural Resources and Forestry; GeoNames CC BY 4.0; Mapzen elevation tiles")
            except Exception as exc:print("Canadian island polygon:",url,exc,flush=True)
    return overpass_capture(item,matches,root,area)
