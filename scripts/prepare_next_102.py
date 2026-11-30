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
from prepare_europe_000317_000341 import ROWS, design, normal, distance

BASE=Path("data/collections/next-000317-000418")
PIPE=Path("data/collections/alphabet-000257-000308/rendering")
EDITION="alphabet-chromatic-20261130"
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
    p.add_argument("--retry-only",action="store_true",help="Render only the 19 candidates blocked in run 46366299003")
    args=p.parse_args()
    candidates=[dict(id=f"{317+i:06d}",name=n,aliases=a.split("|"),country_code=cc,country=c,region=r,water=w,reference_seed=[x,y],area_range=[lo,hi]) for i,(n,a,cc,c,r,w,x,y,lo,hi) in enumerate(ROWS)]
    candidates+=json.loads((BASE/"candidate-seeds.json").read_text())
    assert len(candidates)==102 and len({c["id"] for c in candidates})==102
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
        if BASE not in f.parents:
            prior.append((str(f),shape(json.loads(f.read_text()))))
    root=BASE/f"batch-{args.start:06d}-{args.end:06d}"
    root.mkdir(parents=True,exist_ok=True)
    done=[];fail=[]
    def record():
        (root/"result.json").write_text(json.dumps(dict(completed=done,failed=fail),ensure_ascii=False,indent=2)+"\n")
    for item in candidates:
        ident=item["id"];name=item["name"]
        if not args.start<=int(ident)<=args.end:continue
        if args.retry_only and int(ident) not in {317,329,341,350,354,368,380,381,387,388,395,397,400,406,408,411,414,415,416}:continue
        try:
            if ident in ids.values() or any(normal(n)==normal(name) for n in ids):
                raise ValueError("Already registered")
            lon,lat=item["reference_seed"];cc=item["country_code"]
            if ident=="000317":cc="AX";item["country"]="Åland (Finland)"
            if ident=="000350":item["area_range"]=[75,115] # Batan 95.18 km²: ACRS2017 study
            if name=="Vasilievsky Island":
                raise ValueError("Needs independently captured OSM physical riverbanks, not a sea polygon")
            level=3 if name=="Wolfe Island" else 1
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
                for prefix in ("islandof","isleof","pulau","nisos","ostrov","islad e".replace(" ",""),"isla","ilede","ile","dao"):
                    if v.startswith(prefix) and len(v)>len(prefix)+2:v=v[len(prefix):];break
                for suffix in ("island","jima","shima"):
                    if v.endswith(suffix) and len(v)>len(suffix)+2:v=v[:-len(suffix)];break
                return v
            keys={namekey(x) for x in aliases}
            nearby=[r for r in by_cc.get(cc,[]) if r.get("sourceId") not in curated and distance(r,lon,lat)<100]
            explicit={"000317":"geonames:661485","000329":"geonames:262089","000341":"geonames:253923","000354":"geonames:1643838","000400":"geonames:6631955"}
            matches=[r for r in nearby if normal(r["name"]) in aliases or namekey(r["name"]) in keys or r["sourceId"]==explicit.get(ident)]
            if ident in explicit:matches=[r for r in matches if r["sourceId"]==explicit[ident]]
            if not matches:
                # A seed is not a GeoNames identity: show actual nearby names for
                # subsequent manual verification, never invent a source ID.
                print(ident,"nearby candidates:",[(q["name"],q["sourceId"],round(distance(q,lon,lat),1)) for q in sorted(nearby,key=lambda q:distance(q,lon,lat))[:15]],flush=True)
                raise ValueError("No matching unused GeoNames island record; check aliases")
            low,high=item["area_range"]
            options=[]
            for r in matches:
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
            if not options and matches and ident not in {"000411","000414"}:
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
            if not options and ident in {"000395","000397","000400","000406","000408","000368","000380","000381","000387","000388","000415","000416"}:
                # Independently supplied seed can identify a polygon when the gazetteer
                # reference lies offshore. Both points must be near that polygon.
                frame=gpd.read_file(shape_dir/f"GSHHS_f_L{level}.shp",bbox=(lon-.18,lat-.18,lon+.18,lat+.18))
                diagnostics=[]
                for g in frame.geometry:
                    if not g.is_valid or g.geom_type!="Polygon":continue
                    if g.distance(Point(lon,lat))>.08:continue
                    measured=area(g)
                    diagnostics.append((round(measured,2),round(g.distance(Point(lon,lat)),5)))
                    if not low<measured<high:continue
                    for r in matches:
                        if g.distance(Point(r["longitude"],r["latitude"]))<=.12:options.append((r,g,[g]))
                print(ident,"seed polygon diagnostics:",diagnostics[:30],flush=True)
            if not options:
                print(ident,"shoreline diagnostic:",[(q["name"],q["longitude"],q["latitude"]) for q in matches],flush=True)
                raise ValueError("No physical shoreline within expected area range")
            r,g,parts=min(options,key=lambda o:distance(o[0],lon,lat))
            if any(not g.equals(other) for _,other,_ in options):
                raise ValueError("Multiple distinct physical islands match candidate")
            if name=="Ross Island":
                raise ValueError("Needs independent review of ice-shelf/coastline distinction")
            for oldname,_,_,y,x,*_ in registry:
                if isinstance(x,(int,float)) and isinstance(y,(int,float)) and g.covers(Point(x,y)):
                    raise ValueError("Existing registry point lies on island: "+oldname)
            for label,old in prior:
                if not old.is_empty and g.intersects(old) and g.intersection(old).area/max(1e-14,min(g.area,old.area))>=.8:
                    raise ValueError("Possible physical duplicate: "+label)
            waters=[]
            for part in parts:
                for w in gpd.read_file(shape_dir/f"GSHHS_f_L{level+1}.shp",bbox=part.bounds).geometry:
                    if w.is_valid and part.covers(w.representative_point()):waters.append(w.intersection(part))
            original_point=[r["longitude"],r["latitude"]]
            interior=g.representative_point() if not g.covers(Point(*original_point)) else Point(*original_point)
            point=[interior.x,interior.y]
            settlements=[s for s in cities if s["country"]==cc and g.covers(Point(s["lon"],s["lat"]))]
            settlement=max(settlements,key=lambda s:s["population"]) if settlements else None
            # Include only source aliases physically inside the chosen island.
            source_aliases=sorted({q["sourceId"] for q in matches if q["sourceId"]!=r["sourceId"] and g.covers(Point(q["longitude"],q["latitude"]))})
            if level==3:ocean=None
            elif cc=="AQ" or item["water"]=="Southern Ocean":ocean="Southern Ocean"
            elif item["water"] in ["Arctic Ocean","Barents Sea","Hudson Bay","Ungava Bay"]:ocean="Arctic Ocean"
            elif int(ident)<=341 or 367<=int(ident)<=391:
                ocean="Pacific Ocean" if item["water"] in ["North Pacific Ocean","Gulf of Alaska","San Francisco Bay","Puget Sound","Pacific Ocean"] else "Atlantic Ocean"
            elif item["water"] in ["Indian Ocean","Andaman Sea"]:ocean="Indian Ocean"
            elif item["water"] in ["South Atlantic Ocean","North Atlantic Ocean","Baltic Sea","Mediterranean Sea"]:ocean="Atlantic Ocean"
            elif cc in ["JP","PW","PH","PG","TH","VN","MP","NZ","NC","RU","ID"]:ocean="Pacific Ocean"
            else:ocean=None
            if ocean is None and level==1:
                raise ValueError("Ocean classification needs independent review")
            c=dict(id=ident,letter=name[0].upper(),name=name,slug=normal(name),collection="Chromatic Islands · World Expedition",country_code=cc,country=item["country"],region=item["region"],reference=point,source_id=r["sourceId"],source_name=r["name"],source_reference=original_point,source_reference_adjusted=point!=original_point,source_aliases=source_aliases,island_type="Lake Island" if level==3 else "Sea Island",water_type="Freshwater" if level==3 else "Saltwater",water_body=item["water"],ocean=ocean,largest_settlement=settlement["name"] if settlement else None,largest_settlement_evidence=settlement,settlement_note="Highest population among contained GeoNames cities500 points; not independently exhaustive.",coastline_source="https://www.soest.hawaii.edu/wessel/gshhg/",coastline_feature_type=f"GSHHG 2.3.7 full-resolution L{level}",coastline_points=sum(len(q.exterior.coords) for q in parts),area_km2=area(g),gshhg_area_km2=area(g),gshhg_overlap_fraction=1.0,area_source="GSHHG physical shoreline geodesic area; approximate",water_count=len(waters),water_sources=[f"GSHHG 2.3.7 full-resolution L{level+1}"] if waters else [],reference_checked=True,political_boundaries=False,antimeridian_split_parts=len(parts),palettes={},background_names={},color_families={},chromatic_design={},lighting_design={})
            for e,edition in enumerate(("N","S")):
                palette,field,light=design(int(ident)-317,e)
                c["palettes"][edition]=palette;c["chromatic_design"][edition]=field;c["lighting_design"][edition]=light
                c["background_names"][edition]=f"World Chromatic {(int(ident)-317)*2+e+1:03d}";c["color_families"][edition]="Multicolor"
            prefix=ident+"-"+c["slug"]
            for suffix,geom in [("coastline",g),("water",unary_union(waters))]:
                (root/(prefix+"-"+suffix+".geojson")).write_text(json.dumps(mapping(geom),separators=(",",":"))+"\n")
            (root/(prefix+".json")).write_text(json.dumps(c,ensure_ascii=False,indent=2)+"\n")
            # One config per call isolates terrain failure to this island.
            (root/"geography-validation.json").write_text(json.dumps([c],ensure_ascii=False,indent=2)+"\n")
            if args.render:
                subprocess.run([sys.executable,str(PIPE/"render_african_collection.py"),"--source",str(root),"--cache",str(args.cache),"--edition-dir",EDITION,"--style","bouvet-original","--variable-lighting","--resume"],check=True)
                for e in ("N","S"):
                    png=Path("public/drafts")/ident/EDITION/(ident+"-"+e+"-draft.png")
                    meta=json.loads(png.with_suffix(".json").read_text())
                    with Image.open(png) as im:assert im.size==(2048,2048)
                    assert hashlib.sha256(png.read_bytes()).hexdigest()==meta["artwork_sha256"]
                    assert meta["land_coverage_fraction"]>=.995 and meta["palette_stop_count"]>=7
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
