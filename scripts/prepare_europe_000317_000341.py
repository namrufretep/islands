"""Prepare the first 25 candidates from PROJECT-CHECKPOINT, without minting.

Run from repository root with the original GSHHG full-resolution shapefiles
and GeoNames cities500.zip. The coordinates and ranges below are provisional
cross-checks, not NFT facts. Stop if a source record or physical shape is ambiguous.
"""
import argparse, colorsys, hashlib, itertools, json, math, random, re, subprocess, sys, unicodedata
from pathlib import Path
from shapely.geometry import Point, shape

ROOT = Path("data/collections/europe-000317-000341")
PIPE = Path("data/collections/alphabet-000257-000308/rendering")
EDITION = "alphabet-europe-20261129"
# name, alternative gazetteer names, ISO, country, region, water, lon, lat, area range
ROWS = [
("Åland (Fasta Åland)", "Fasta Åland|Åland|Ålands huvudö", "FI", "Finland", "Åland", "Baltic Sea", 20.0, 60.23, 500, 800),
("Aegina", "Aigina|Nisos Aigina|Aegina Island", "GR", "Greece", "Saronic Islands", "Aegean Sea", 23.47, 37.73, 65, 110),
("Ameland", "Ameland|Eiland Ameland", "NL", "Netherlands", "West Frisian Islands", "North Sea", 5.76, 53.45, 35, 90),
("Anglesey", "Anglesey|Ynys Môn|Isle of Anglesey", "GB", "United Kingdom", "Wales", "Irish Sea", -4.35, 53.28, 550, 850),
("Austvågøya", "Austvågøya|Austvågøy|Austvagoy", "NO", "Norway", "Lofoten", "Norwegian Sea", 14.65, 68.32, 400, 650),
("Averøya", "Averøya|Averøy|Averoy", "NO", "Norway", "Møre og Romsdal", "Norwegian Sea", 7.57, 63.02, 100, 220),
("Barra", "Barra|Isle of Barra", "GB", "United Kingdom", "Outer Hebrides", "North Atlantic Ocean", -7.46, 56.98, 40, 85),
("Benbecula", "Benbecula|Beinn na Faoghla", "GB", "United Kingdom", "Outer Hebrides", "North Atlantic Ocean", -7.31, 57.44, 60, 110),
("Canna", "Canna|Isle of Canna", "GB", "United Kingdom", "Inner Hebrides", "Sea of the Hebrides", -6.55, 57.06, 7, 18),
("Colonsay", "Colonsay|Isle of Colonsay", "GB", "United Kingdom", "Inner Hebrides", "North Atlantic Ocean", -6.2, 56.08, 25, 55),
("Foula", "Foula|Foula Island", "GB", "United Kingdom", "Shetland", "North Atlantic Ocean", -2.07, 60.14, 8, 20),
("Fyn", "Fyn|Funen", "DK", "Denmark", "Danish islands", "Baltic Sea", 10.3, 55.33, 2500, 3500),
("Gavdos", "Gavdos|Nisos Gavdos|Gaudos", "GR", "Greece", "Crete region", "Libyan Sea", 24.09, 34.84, 20, 45),
("Harris and Lewis", "Lewis with Harris|Lewis and Harris|Harris and Lewis|Isle of Lewis|Lewis", "GB", "United Kingdom", "Outer Hebrides", "North Atlantic Ocean", -6.65, 58.08, 1700, 2500),
("Helgoland", "Helgoland|Heligoland|Helgoland Hauptinsel", "DE", "Germany", "German Bight", "North Sea", 7.89, 54.18, 0.4, 2.5),
("Hailuoto", "Hailuoto|Karlö", "FI", "Finland", "Northern Ostrobothnia", "Bothnian Bay", 24.74, 65.02, 120, 260),
("Islay", "Islay|Isle of Islay", "GB", "United Kingdom", "Inner Hebrides", "North Atlantic Ocean", -6.25, 55.76, 500, 750),
("Kefalonia", "Kefalonia|Cephalonia|Kefallinia|Nisos Kefallinia", "GR", "Greece", "Ionian Islands", "Ionian Sea", 20.57, 38.23, 600, 900),
("Langeland", "Langeland", "DK", "Denmark", "Danish islands", "Baltic Sea", 10.78, 54.91, 220, 350),
("Lismore", "Lismore|Isle of Lismore", "GB", "United Kingdom", "Inner Hebrides", "Loch Linnhe", -5.49, 56.51, 15, 35),
("Læsø", "Læsø|Laeso", "DK", "Denmark", "Kattegat", "Kattegat", 11.03, 57.27, 85, 145),
("Mull", "Mull|Isle of Mull", "GB", "United Kingdom", "Inner Hebrides", "Sea of the Hebrides", -6.0, 56.47, 700, 1050),
("Orkney Mainland", "Mainland|Orkney Mainland|Mainland Orkney|Pomona", "GB", "United Kingdom", "Orkney", "North Atlantic Ocean", -3.12, 59.0, 350, 650),
("Samothrace", "Samothrace|Samothraki|Nisos Samothraki", "GR", "Greece", "North Aegean", "Aegean Sea", 25.57, 40.46, 140, 230),
("Sifnos", "Sifnos|Nisos Sifnos|Siphnos", "GR", "Greece", "Cyclades", "Aegean Sea", 24.71, 36.97, 60, 100),
]

def normal(s):
    s = unicodedata.normalize("NFKD", s.lower()).replace("ø", "o").replace("æ", "ae").replace("ð", "d")
    return "".join(c for c in s if c.isascii() and c.isalnum())

def distance(row, lon, lat):
    return math.hypot((row["longitude"]-lon)*math.cos(math.radians(lat)), row["latitude"]-lat)*111

def rgb(h, s, l):
    return "#"+"".join(f"{round(c*255):02x}" for c in colorsys.hls_to_rgb(h%360/360,l,s))

def design(i, edition):
    # Independent deterministic palettes; a broad spatial field and directional
    # sculptural lighting are separate in the established chromatic renderer.
    rng=random.Random(20261129*1000+i*2+edition)
    j=i*2+edition
    h=(j*137.507764+21)%360
    hs=[h,(h+72+rng.randrange(0,35))%360,(h+187+rng.randrange(0,43))%360]
    profiles=["Electric contrast","Pale mineral","Dark iridescence","Oxidised accents","Ink and acid","Jewel stone","Smoky pigment","Mist and fluorescence"]
    profile=j%len(profiles)
    count=7+j%4
    light=[(.16,.83),(.58,.93),(.12,.48),(.26,.77),(.09,.84),(.21,.76),(.25,.68),(.44,.90)][profile]
    sat=[.77,.35,.64,.59,.79,.70,.38,.56][profile]
    colors=[rgb(hs[k%3]+rng.uniform(-13,13),min(.96,sat+rng.uniform(-.13,.13)),light[0]+(light[1]-light[0])*k/(count-1)) for k in range(count)]
    background=rgb(h+155+rng.uniform(-30,30), .21+rng.random()*.32, [.11,.85,.08,.23,.09,.16,.53,.90][profile])
    az=[0,45,90,135,180,225,270,315][(i+edition*3)%8]
    directions=["top","upper_right","right","lower_right","bottom","lower_left","left","upper_left"]
    field={"colour_profile":profiles[profile],"field_mode":["sweeping","crossflow","confluence","halo"][(i+edition)%4],"field_angle_degrees":rng.uniform(0,360),"phase":rng.uniform(0,2*math.pi),"centre_x":rng.uniform(-.65,.65),"centre_y":rng.uniform(-.65,.65),"hue_families":[f"Hue {round(x)}°" for x in hs],"palette_stop_count":count,"colour_placement":"artistic; not geological or land-cover classification"}
    lighting={"screen_direction":directions[az//45],"azimuth_degrees":az,"elevation_degrees":35+(j*7)%23,"shadow_distance_px":9+j%8}
    return [colors,background,profiles[profile]],field,lighting

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--source-dir",type=Path,required=True)
    p.add_argument("--cities",type=Path,required=True)
    p.add_argument("--cache",type=Path,required=True)
    p.add_argument("--render",action="store_true",help="Render after geographic checks; never register automatically.")
    a=p.parse_args()
    app=Path("src/main.js").read_text()
    ids=json.loads(re.search(r"const draftIds=(.*?);",app).group(1))
    registry=json.loads(re.search(r"const registry=(.*?);",app).group(1))
    curated=set(json.loads(re.search(r"const curatedGeoNamesIds=(.*?);",app).group(1)))
    world=json.loads(Path("public/data/world-islands.json").read_text())
    ROOT.mkdir(parents=True,exist_ok=True)
    configs=[]
    failures=[]
    for i,(name,aliases,cc,country,region,water,lon,lat,low,high) in enumerate(ROWS):
        ident=f"{317+i:06d}"
        if ident in ids.values() or any(normal(n)==normal(name) for n in ids):
            failures.append(f"{ident} {name}: already registered");continue
        keys={normal(x) for x in (name+"|"+aliases).split("|")}
        matches=[r for r in world if r.get("countryCode")==cc and normal(r["name"]) in keys and distance(r,lon,lat)<45 and r["sourceId"] not in curated]
        matches.sort(key=lambda r:distance(r,lon,lat))
        if not matches:
            failures.append(f"{ident} {name}: no unused matching gazetteer record near search seed");continue
        # The physical polygon must later contain all accepted matching aliases.
        r=matches[0]
        if any(distance(x,r["longitude"],r["latitude"])>30 for x in matches):
            failures.append(f"{ident} {name}: geographically ambiguous gazetteer records");continue
        cfg={"id":ident,"letter":name[0].upper(),"name":name,"slug":normal(name),"collection":"Europe & North Atlantic · Chromatic Stone","country_code":cc,"country":country,"region":region,"reference":[r["longitude"],r["latitude"]],"source_id":r["sourceId"],"source_name":r["name"],"source_aliases":[x["sourceId"] for x in matches[1:]],"island_type":"Sea Island","water_type":"Saltwater","water_body":water,"ocean":"Atlantic Ocean","largest_settlement":None,"expected_area_range_km2":[low,high],"palettes":{},"background_names":{},"color_families":{},"chromatic_design":{},"lighting_design":{}}
        for e,edition in enumerate(("N","S")):
            palette,field,light=design(i,e)
            cfg["palettes"][edition]=palette
            cfg["chromatic_design"][edition]=field
            cfg["lighting_design"][edition]=light
            cfg["background_names"][edition]=f"European Chromatic {i*2+e+1:02d}"
            cfg["color_families"][edition]="Multicolor"
        configs.append(cfg)
    if failures:
        raise SystemExit("\n".join(failures))
    assert len(configs)==25
    assert len({c["source_id"] for c in configs})==25
    assert len({tuple(c["palettes"][e][0]) for c in configs for e in ("N","S")})==50
    assert len({c["palettes"][e][1] for c in configs for e in ("N","S")})==50
    (ROOT/"collection-config.json").write_text(json.dumps(configs,ensure_ascii=False,indent=2)+"\n")
    subprocess.run([sys.executable,str(PIPE/"prepare_alphabet_geography.py"),"--source-dir",str(a.source_dir),"--cities",str(a.cities),"--source",str(ROOT)],check=True)
    verified=json.loads((ROOT/"geography-validation.json").read_text())
    by_id={r["sourceId"]:r for r in world}
    prior=[]
    for f in Path("data/collections").rglob("*-coastline.geojson"):
        if ROOT not in f.parents:
            prior.append((str(f),shape(json.loads(f.read_text()))))
    for c in verified:
        prefix=c["id"]+"-"+c["slug"]
        g=shape(json.loads((ROOT/(prefix+"-coastline.geojson")).read_text()))
        low,high=c["expected_area_range_km2"]
        assert g.is_valid and low<c["area_km2"]<high,(c["name"],c["area_km2"],low,high)
        for sid in [c["source_id"],*c["source_aliases"]]:
            r=by_id[sid]
            assert g.covers(Point(r["longitude"],r["latitude"])),(c["name"],"alias outside island",sid)
        for name,_,_,lat,lon,*_ in registry:
            if isinstance(lat,(int,float)) and isinstance(lon,(int,float)):
                assert not g.covers(Point(lon,lat)),(c["name"],"existing registry point inside island",name)
        for label,old in prior:
            if old.is_empty or not g.intersects(old):continue
            assert g.intersection(old).area/max(1e-14,min(g.area,old.area))<.8,(c["name"],"possible physical duplicate",label)
        prior.append((c["name"],g))
    print("25 geographic candidates passed area, alias and available previous-coastline checks.")
    if a.render:
        subprocess.run([sys.executable,str(PIPE/"render_african_collection.py"),"--source",str(ROOT),"--cache",str(a.cache),"--edition-dir",EDITION,"--style","bouvet-original","--variable-lighting","--resume"],check=True)
        for c in verified:
            for e in ("N","S"):
                png=Path("public/drafts")/c["id"]/EDITION/(c["id"]+"-"+e+"-draft.png")
                meta=json.loads(png.with_suffix(".json").read_text())
                assert hashlib.sha256(png.read_bytes()).hexdigest()==meta["artwork_sha256"]
                assert meta["land_coverage_fraction"]>=.995 and meta["palette_stop_count"]>=7
        print("50 image hashes and DEM coverage checks passed. Review originals before registering.")

if __name__=="__main__":
    main()
