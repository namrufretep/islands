"""Wolfe Island: authoritative Ontario OHN physical shoreline and water polygons."""
import gzip, hashlib, json, urllib.parse
from shapely.geometry import shape, Point, Polygon, box
from shapely.ops import polygonize, unary_union
from shapely import set_precision, make_valid
from gap13_final_capture import get, choose, capture as fallback
SERVICE="https://ws.lioservices.lrc.gov.on.ca/arcgis2/rest/services/LIO_OPEN_DATA/LIO_Open01/MapServer/"
BBOX=(-76.65,43.99,-76.00,44.38)
def download(layer):
    query=SERVICE+str(layer)+"/query?"
    params=dict(where="1=1",geometry=",".join(map(str,BBOX)),geometryType="esriGeometryEnvelope",inSR=4326,outSR=4326,spatialRel="esriSpatialRelIntersects",outFields="OBJECTID,OGF_ID",returnGeometry="true",f="geojson",orderByFields="OBJECTID",resultRecordCount=1000)
    all_features=[];raw_pages=[]
    for offset in range(0,20000,1000):
        params["resultOffset"]=offset
        url=query+urllib.parse.urlencode(params)
        raw=get(url,60000000);data=json.loads(raw)
        if "error" in data:raise ValueError(data["error"])
        f=data.get("features",[])
        if not f:break
        all_features.extend(f);raw_pages.append(data)
        if len(f)<1000 and not data.get("exceededTransferLimit",False) and not data.get("properties",{}).get("exceededTransferLimit",False):break
    else:raise ValueError("Exceeded bounded page count")
    assert all_features and len({f["properties"]["OBJECTID"] for f in all_features})==len(all_features)
    return [shape(f["geometry"]) for f in all_features if f.get("geometry")],raw_pages
def parts(g):
    if g.geom_type=="Polygon":yield g
    elif hasattr(g,"geoms"):
        for p in g.geoms:yield from parts(p)
def capture(item,matches,root,area):
    if item["id"]!="000416":return fallback(item,matches,root,area)
    ref=Point(*item["independent_reference"])
    errors=[]
    for layer in (14,25):
        try:
            geometries,pages=download(layer)
            raw=json.dumps(pages,separators=(",",":")).encode()
            evidence=root/(item["id"]+"-ohn-"+str(layer)+".json.gz")
            evidence.write_bytes(gzip.compress(raw,mtime=0))
            # Merge only geometries from the same authoritative physical dataset.
            # Precision of 1e-7 degrees is below a centimetre; no artificial joins.
            local=box(*BBOX)
            union=unary_union([set_precision(make_valid(g.intersection(local)),1e-7) for g in geometries if not g.is_empty])
            if layer==14:
                candidates=list(polygonize(union))
                water_polys=[]
            else:
                candidates=list(parts(local.difference(union)))
                water_polys=list(parts(union))
            print("OHN layer",layer,"features",len(geometries),"polygons containing official reference",[(round(area(p),3),p.bounds,any(p.covers(Point(r["longitude"],r["latitude"])) for r in matches)) for p in candidates if p.covers(ref)],flush=True)
            # The Canadian government identifies FDEQW as an island in Frontenac.
            # The legacy GeoNames point is outside its measured shoreline.
            # Preserve the named source ID, log its discrepancy, and validate
            # against the independent authoritative identity instead.
            official={"longitude":ref.x,"latitude":ref.y}
            g=choose(candidates,item,[official],area)
            assert g.covers(ref)
            assert -76.55<g.bounds[0]<-76.45 and -76.25<g.bounds[2]<-76.12
            assert 44.06<g.bounds[1]<44.13 and 44.20<g.bounds[3]<44.27
            assert len(matches)==1,"Ambiguous legacy named record"
            r=matches[0]
            print("Official CGNDB FDEQW supersedes legacy point:",r["sourceId"],r["name"],r["longitude"],r["latitude"],flush=True)
            assert not g.intersects(local.boundary),"Clipped island not allowed"
            assert len(g.exterior.coords)>=100,"Insufficient shoreline detail"
            waters=[w for w in water_polys if g.contains(w) and not g.boundary.intersects(w.boundary)]
            
            return r,g,waters,dict(official_reference_source="https://geonames.nrcan.gc.ca/search-place-names/unique?id=FDEQW",official_reference=[ref.x,ref.y],legacy_reference_discrepancy="Legacy GeoNames named record is outside authoritative physical island polygon; official CGNDB FDEQW reference used instead",coastline_source=SERVICE+str(layer),coastline_feature_type="Ontario Hydro Network physical shoreline" if layer==14 else "Ontario Hydro Network land complement of physical waterbody polygons",area_source="Ontario Hydro Network geodesic physical shoreline area; approximate",coastline_capture=evidence.name,coastline_capture_sha256=hashlib.sha256(raw).hexdigest(),water_sources=[SERVICE+"25"] if waters else [],attribution="Contains information licensed under the Open Government Licence – Ontario; GeoNames CC BY 4.0; Mapzen elevation tiles")
        except Exception as exc:
            errors.append(str(exc));print("OHN layer",layer,"failed:",exc,flush=True)
    raise ValueError("OHN shoreline validation failed: "+"; ".join(errors))
