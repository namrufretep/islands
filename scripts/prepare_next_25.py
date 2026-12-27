"""Generate validated Soft Stone draft pairs; never register or mint.
Run in repository root. Candidate seeds and area intervals are provisional.
A failure is recorded per island, never replaced with an invented shape.
"""
import argparse, csv, hashlib, io, json, math, re, subprocess, sys, zipfile
from pathlib import Path
import geopandas as gpd
from shapely.geometry import Point, mapping, shape, Polygon
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
from shapely.affinity import translate
from pyproj import Geod
from PIL import Image
from prepare_europe_000317_000341 import normal, distance
from next_25_design import design
from gap13_osm_capture import capture

BASE=Path("data/collections/next-000505-000529")
PIPE=Path("data/collections/alphabet-000257-000308/rendering")
EDITION="bouvet-mineral-world-20261227"
geod=Geod(ellps="WGS84")
def area(g):
    if g.geom_type=="Polygon":
        return abs(geod.geometry_area_perimeter(orient(g,sign=1))[0])/1e6
    return sum(area(part) for part in g.geoms)
def main():
    p=argparse.ArgumentParser()
    p.add_argument("--source-dir",type=Path,required=True)
    p.add_argument("--cities",type=Path,required=True)
    p.add_argument("--cache",type=Path,required=True)
    p.add_argument("--start",type=int,required=True)
    p.add_argument("--end",type=int,required=True)
    p.add_argument("--render",action="store_true")
    args=p.parse_args()
    candidates=json.loads((BASE/"candidate-seeds.json").read_text())
    assert len(candidates)==25 and len({c["id"] for c in candidates})==25
    app=Path("src/main.js").read_text()
    ids=json.loads(re.search(r"const draftIds=(.*?);",app).group(1))
    registry=json.loads(re.search(r"const registry=(.*?);",app).group(1))
    curated=set(json.loads(re.search(r"const curatedGeoNamesIds=(.*?);",app).group(1)))
    world=json.loads(Path("public/data/world-islands.json").read_text())
    by_cc={}
    for r in world:
        by_cc.setdefault(r.get("countryCode"),[]).append(r)
    cities=[]
    with zipfile.ZipFile(args.cities) as z:
        with z.open("cities500.txt") as f:
            for r in csv.reader(io.TextIOWrapper(f,encoding="utf8"),delimiter="\t"):
                cities.append(dict(name=r[1],country=r[8],lon=float(r[5]),lat=float(r[4]),population=int(r[14] or 0),source="https://www.geonames.org/"+r[0]))
    prior=[]
    for f in Path("data/collections").rglob("*-coastline.geojson"):
        if not any(part.startswith("batch-") for part in f.parts):
            prior.append((str(f),shape(json.loads(f.read_text()))))
    root=BASE/f"batch-{args.start:06d}-{args.end:06d}"
    root.mkdir(parents=True,exist_ok=True)
    done=[];fail=[]
    def record():
        (root/"result.json").write_text(json.dumps(dict(completed=done,failed=fail),ensure_ascii=False,indent=2)+"\n")
    for item in candidates:
        ident=item["id"];name=item["name"]
        if not args.start<=int(ident)<=args.end:continue
        try:
            if ident in ids.values() or any(normal(n)==normal(name) for n in ids):
                raise ValueError("Already registered")
            lon,lat=item["reference_seed"];cc=item["country_code"]
            if ident=="000317":cc="AX";item["country"]="Åland (Finland)"
            if ident=="000350":item["area_range"]=[75,115] # Batan 95.18 km²: ACRS2017 study
            level=3 if item.get("island_type")=="Lake Island" else 1
            shape_dir=args.source_dir/"GSHHS_shp/f"
            # Names are matched to unused GeoNames points; search seed never becomes
            # published identity unless the actual coastline also passes the checks.
            extra={
                "000317":["Aland Island","Ahvenanmaa","Fasta Aland","Alands huvudö","Aland"],
                "000324":["Island of Benbecula","Benbecula Island","Beinn na Faoghla"],
                "000325":["Island of Canna","Canna Island","Canaigh"],
                "000329":["Gavdos Island","Nisos Gavdhos","Gavdhos","Nisos Gaudos"],
                "000334":["Kefallinia","Kefalonia Island","Cephalonia Island","Nisos Kefallinia","Nisos Kefallonia","Kefallinia Island"],
                "000336":["Island of Lismore","Lismore Island","Lios Mor"],
                "000337":["Læsø Island","Laesoe","Laeso","Læsø"],
                "000341":["Nisos Sifnos","Nisos Siphnos","Sifnos Island"],
                "000344":["Pulau Bangka","Banka","Banka Island","Bangka"],
                "000345":["Pulau Belitung","Billiton","Belitung Island"],
                "000348":["Pulau Buru","Boeroe","Buru"],
                "000349":["Pulau Seram","Ceram Island","Seram Island","Seram"],
                "000352":["Minamidaitō-jima","Minami Daito Jima","Minami-daito","Minamidaito Jima"],
                "000354":["Pulau Gorom","Goram","Gorong Island","Pulau Gorong"],
                "000361":["New Britain Island","Neu Pommern"],
                "000363":["Dao Phu Quoc","Phu Quoc Island","Đảo Phú Quốc"],
                "000365":["Pulau Sumbawa","Sumbawa Island"],
                "000366":["Tinian Island","Isla Tinian"],
                "000376":["Curacao Island","Curaçao Island","Isla de Curazao"],
                "000380":["Basse-Terre","Île de Basse-Terre","Ile Basse Terre","Basse Terre"],
                "000386":["Martha's Vineyard","Martha’s Vineyard Island","Marthas Vineyard Island"],
                "000388":["Isla de Roatan","Isla Roatán","Roatan Island"],
                "000392":["Grande Terre Island","South Island","Île Grande Terre"],
                "000395":["Ostrov Beringa","Beringa","Bering"],
                "000400":["Isla Decepción","Deception","Deception I"],
                "000407":["Kerguelen Island","Île Grande Terre","Ile de Kerguelen","Grande Terre Island"],
                "000412":["Saint Helena Island","St Helena","St. Helena Island"],
                "000417":["Ammassalik","Angmagssalik Island","Ammassalik Ø","Ammassalik O","Ammassalik Island"]
            }
            aliases={normal(x) for x in [name,*item["aliases"],*extra.get(ident,[])]}
            # Permit common island-name wrappers, not fuzzy unrelated names.
            def namekey(n):
                v=normal(n)
                for prefix in ("islandof","isleof","pulau","nisos","nisi","otok","ilha de".replace(" ",""),"ilhade","ostrov","islad e".replace(" ",""),"isla","ilede","ile","dao"):
                    if v.startswith(prefix) and len(v)>len(prefix)+2:v=v[len(prefix):];break
                for suffix in ("island","jima","shima"):
                    if v.endswith(suffix) and len(v)>len(suffix)+2:v=v[:-len(suffix)];break
                return v
            keys={namekey(x) for x in aliases}
            nearby=[r for r in by_cc.get(cc,[]) if r.get("sourceId") not in curated and distance(r,lon,lat)<100]
            explicit={}
            matches=[r for r in nearby if normal(r["name"]) in aliases or namekey(r["name"]) in keys or r["sourceId"]==explicit.get(ident)]
            if ident in explicit:matches=[r for r in matches if r["sourceId"]==explicit[ident]]
            if not matches and item.get("external_identity") and item.get("identity_source"):
                # Independently documented island identity, not a fictional GeoNames ID.
                matches=[dict(name=name,sourceId=item["external_identity"],longitude=lon,latitude=lat)]
            if not matches:
                # A seed is not a GeoNames identity: show actual nearby names for
                # subsequent manual verification, never invent a source ID.
                print(ident,"nearby candidates:",[(q["name"],q["sourceId"],round(distance(q,lon,lat),1)) for q in sorted(nearby,key=lambda q:distance(q,lon,lat))[:15]],flush=True)
                raise ValueError("No matching unused GeoNames island record; check aliases")
            if item.get("identity_source") and matches:
                # Independent reference can be more accurate than a small-island gazetteer centroid.
                reference=dict(matches[0],longitude=lon,latitude=lat)
                if distance(matches[0],lon,lat)<1: matches.append(reference)
            low,high=item["area_range"]
            options=[]
            for r in ([] if item.get("prefer_osm") or ident=="000414" else matches):
                x,y=r["longitude"],r["latitude"]
                frame=gpd.read_file(shape_dir/f"GSHHS_f_L{level}.shp",bbox=(x-.015,y-.015,x+.015,y+.015))
                for g in frame.geometry:
                    if not g.is_valid or not g.covers(Point(x,y)):continue
                    parts=[g]
                    if g.bounds[0]<=-179.999999 or g.bounds[2]>=179.999999:
                        neg=g.bounds[0]<=-179.999999
                        edge=(179.95,g.bounds[1],180,g.bounds[3]) if neg else (-180,g.bounds[1],-179.95,g.bounds[3])
                        other=gpd.read_file(shape_dir/f"GSHHS_f_L{level}.shp",bbox=edge)
                        u=translate(g,xoff=360) if neg else g
                        for q in other.geometry:
                            moved=q if neg else translate(q,xoff=360)
                            if q.is_valid and u.intersects(moved):parts.append(q)
                    g=unary_union(parts)
                    if low<area(g)<high:options.append((r,g,parts))
            if not options and matches and level==1 and not item.get("prefer_osm"):
                # Gazetteer points can be slightly offshore. Search a bounded
                # window for the nearest polygon, requiring a unique match in
                # the declared area interval and proximity to the independent seed.
                for r in matches:
                    x,y=r["longitude"],r["latitude"]
                    delta=.08
                    frame=gpd.read_file(shape_dir/f"GSHHS_f_L{level}.shp",bbox=(x-delta,y-delta,x+delta,y+delta))
                    for g in frame.geometry:
                        if not g.is_valid or g.geom_type!="Polygon" or not low<area(g)<high:continue
                        if g.distance(Point(x,y))>.025:continue
                        if g.distance(Point(lon,lat))>.08:continue
                        options.append((r,g,[g]))
            if not options and level==1 and not item.get("prefer_osm"):
                # A second local search uses the independently selected seed and
                # requires a unique area-valid polygon close to the named point.
                frame=gpd.read_file(shape_dir/f"GSHHS_f_L{level}.shp",bbox=(lon-.25,lat-.25,lon+.25,lat+.25))
                diagnostics=[]
                for g in frame.geometry:
                    if not g.is_valid or g.geom_type!="Polygon":continue
                    if g.distance(Point(lon,lat))>.1:continue
                    diagnostics.append((round(area(g),2),round(g.distance(Point(lon,lat)),5)))
                    if low<area(g)<high:
                        for r in matches:
                            if g.distance(Point(r["longitude"],r["latitude"]))<=.04:options.append((r,g,[g]))
                print(ident,"physical candidates:",diagnostics[:30],flush=True)
            provenance={}
            waters=[]
            if not options and cc=="AQ":
                # L6 grounding-line polygons exclude floating shelves. Accept only a
                # unique physical polygon near both independently sourced points.
                frame=gpd.read_file(shape_dir/"GSHHS_f_L6.shp",bbox=(lon-2.0,lat-.9,lon+2.0,lat+.9))
                for g in frame.geometry:
                    if not g.is_valid or g.geom_type!="Polygon" or not low<area(g)<high:continue
                    for r in matches:
                        if g.distance(Point(r["longitude"],r["latitude"]))<=.12 and g.distance(Point(lon,lat))<=.18:options.append((r,g,[g]))
            antarctic_level=6
            if not options and ident in {"000400","000408"}:
                # Ice-front data are a distinct physical source, not a grounding line.
                # Only isolated, area-validated polygons qualify; flag for visual review.
                frame=gpd.read_file(shape_dir/"GSHHS_f_L5.shp",bbox=(lon-2,lat-.9,lon+2,lat+.9))
                for g in frame.geometry:
                    if not g.is_valid or g.geom_type!="Polygon" or not low<area(g)<high:continue
                    for r in matches:
                        if g.distance(Point(r["longitude"],r["latitude"]))<=.12 and g.distance(Point(lon,lat))<=.18:options.append((r,g,[g]))
                if options:antarctic_level=5
            if options:
                r,g,parts=min(options,key=lambda o:distance(o[0],lon,lat))
                if any(not g.equals(other) for _,other,_ in options):raise ValueError("Multiple distinct physical islands match candidate")
                if cc!="AQ":
                    for part in parts:
                        for w in gpd.read_file(shape_dir/f"GSHHS_f_L{level+1}.shp",bbox=part.bounds).geometry:
                            if w.is_valid and part.covers(w.representative_point()):waters.append(w.intersection(part))
                else:provenance={"coastline_feature_type":"GSHHG 2.3.7 full-resolution L6 Antarctic grounding line (excludes floating ice shelves)" if antarctic_level==6 else "GSHHG 2.3.7 full-resolution L5 Antarctic ice-front isolated island polygon; floating shelf distinction requires visual review","water_sources":[]}
            elif item.get("osm_bbox"):
                r,g,waters,provenance=capture(item,matches,root,area)
                parts=[g]
                if item.get("prefer_osm") and len(g.exterior.coords)<65: raise ValueError("OSM physical polygon is not sufficiently detailed")
            else:
                raise ValueError("No verified physical island polygon within expected area")
            if item.get("independent_bounds"):
                b=item["independent_bounds"];x0,y0,x1,y1=g.bounds
                assert b[0]<=x0<=x1<=b[2] and b[1]<=y0<=y1<=b[3], "Independent Bering Island extent mismatch"
                assert x1-x0>=.75 and y1-y0>=.60,"Incomplete Bering Island physical extent"
            if item.get("independent_reference"):
                assert g.covers(Point(*item["independent_reference"])),"Official Canadian island reference outside polygon"
            for oldname,_,_,y,x,*_ in registry:
                if isinstance(x,(int,float)) and isinstance(y,(int,float)) and g.covers(Point(x,y)):
                    raise ValueError("Existing registry point lies on island: "+oldname)
            for label,old in prior:
                if not old.is_empty and g.intersects(old) and g.intersection(old).area/max(1e-14,min(g.area,old.area))>=.8:
                    raise ValueError("Possible physical duplicate: "+label)
            original_point=[r["longitude"],r["latitude"]]
            interior=g.representative_point() if not g.covers(Point(*original_point)) else Point(*original_point)
            point=item["independent_reference"] if ident=="000416" else [interior.x,interior.y]
            assert g.covers(Point(*point))
            settlements=[s for s in cities if s["country"]==cc and g.covers(Point(s["lon"],s["lat"]))]
            settlement=max(settlements,key=lambda s:s["population"]) if settlements else None
            # Include only source aliases physically inside the chosen island.
            source_aliases=sorted({q["sourceId"] for q in matches if q["sourceId"]!=r["sourceId"] and g.covers(Point(q["longitude"],q["latitude"]))})
            ocean=item['ocean']
            if ocean is None and level!=3:
                raise ValueError("Ocean classification needs independent review")
            c=dict(id=ident,letter=name[0].upper(),name=name,slug=normal(name),collection="Bouvet Mineral · World Atlas",country_code=cc,country=item["country"],region=item["region"],reference=point,source_id=r["sourceId"],source_name=r["name"],source_reference=original_point,source_reference_adjusted=point!=original_point,source_aliases=source_aliases,island_type=item.get("island_type","Sea Island"),water_type=item.get("water_type","Saltwater"),water_body=item["water"],ocean=ocean,largest_settlement=settlement["name"] if settlement else None,largest_settlement_evidence=settlement,settlement_note="Highest population among contained GeoNames cities500 points; not independently exhaustive.",coastline_source="https://www.soest.hawaii.edu/wessel/gshhg/",coastline_feature_type=f"GSHHG 2.3.7 full-resolution L{level}",coastline_points=sum(len(q.exterior.coords) for q in parts),area_km2=area(g),gshhg_area_km2=area(g),gshhg_overlap_fraction=1.0,area_source="GSHHG physical shoreline geodesic area; approximate",water_count=len(waters),water_sources=[f"GSHHG 2.3.7 full-resolution L{level+1}"] if waters else [],reference_checked=True,political_boundaries=False,antimeridian_split_parts=len(parts),palettes={},background_names={},color_families={},chromatic_design={},mineral_design={},lighting_design={})
            c.update(provenance)
            c["identity_source"]=item.get("identity_source") or "https://www.geonames.org/"+str(r["sourceId"]).removeprefix("geonames:")
            c["geonames_source_id"]=None if r["sourceId"]==item.get("external_identity") else r["sourceId"]
            if c["geonames_source_id"] is None: c["identity_review_required"]=True
            if level==3 and area(g)<.15: c["terrain_resolution_note"]="Fine shoreline; public elevation grid may be coarse relative to small island. Relief is artistic."
            if provenance and not provenance.get("coastline_feature_type","").startswith("GSHHG"):
                c.pop("gshhg_area_km2",None);c.pop("gshhg_overlap_fraction",None)
            if item.get("area_validation_sources"):c["area_validation_sources"]=item["area_validation_sources"]
            if item.get("area_validation_note"):c["area_validation_note"]=item["area_validation_note"]
            if cc=="AQ":c["water_sources"]=[]
            for e,edition in enumerate(("N","S")):
                palette,field,light=design(ident,e)
                c["palettes"][edition]=palette;c["lighting_design"][edition]=light;c["mineral_design"][edition]=field
                c["background_names"][edition]=f"World Mineral {ident}-{edition}";c["color_families"][edition]=palette[2]
            prefix=ident+"-"+c["slug"]
            for suffix,geom in [("coastline",g),("water",unary_union(waters))]:
                (root/(prefix+"-"+suffix+".geojson")).write_text(json.dumps(mapping(geom),separators=(",",":"))+"\n")
            (root/(prefix+".json")).write_text(json.dumps(c,ensure_ascii=False,indent=2)+"\n")
            # One config per call isolates terrain failure to this island.
            (root/"geography-validation.json").write_text(json.dumps([c],ensure_ascii=False,indent=2)+"\n")
            if args.render:
                subprocess.run([sys.executable,str(PIPE/"render_african_collection.py"),"--source",str(root),"--cache",str(args.cache),"--edition-dir",EDITION,"--style","bouvet-original","--variable-lighting","--smooth-coast"],check=True)
                for e in ("N","S"):
                    png=Path("public/drafts")/ident/EDITION/(ident+"-"+e+"-draft.png")
                    meta=json.loads(png.with_suffix(".json").read_text())
                    if c.get("coastline_feature_type","").startswith("OpenStreetMap"):
                        meta["geography_note"]="Physical shoreline from OpenStreetMap water-edge geometry, verified against named island reference and provisional area interval; area approximate. Artistic terrain relief."
                        png.with_suffix(".json").write_text(json.dumps(meta,ensure_ascii=False,indent=2)+"\n")
                    with Image.open(png) as im:assert im.size==(2048,2048)
                    assert hashlib.sha256(png.read_bytes()).hexdigest()==meta["artwork_sha256"]
                    assert meta["land_coverage_fraction"]>=.995 and 3<=len(meta["palette"])<=6 and meta["smooth_coast"] and meta["coastal_rim_width_px"]==3.4 and meta["palette_with_background_count"]<=7
            done.append(c);prior.append((name,g));curated.update([r["sourceId"],*source_aliases])
            print(ident,name,"passed",flush=True)
        except Exception as exc:
            fail.append(dict(id=ident,name=name,error=str(exc)))
            print(ident,name,"BLOCKED:",exc,flush=True)
        record()
    (root/"geography-validation.json").write_text(json.dumps(done,ensure_ascii=False,indent=2)+"\n")
    record()
    print("Completed:",len(done),"Blocked:",len(fail),flush=True)
    if fail:sys.exit(1)
if __name__=="__main__":main()
