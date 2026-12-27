"""Re-render the exact reviewed geographical data; update artistic fields only."""
from pathlib import Path
import json,shutil,hashlib,subprocess,sys
from PIL import Image
baseline=Path("baseline")
start,end=map(int,sys.argv[1:3])
source=Path("recolour-source")
source.mkdir(exist_ok=True)
target=Path("recolour-output")
target.mkdir(exist_ok=True)
config=json.loads((baseline/"review/verified-review.json").read_text())
colour=json.loads(Path("data/collections/next-000505-000529/colour-v2.json").read_text())
colour={c["id"]:c for c in colour}
assert len(colour)==25 and len(config)==25
assert len({colour[i][e]["background"] for i in colour for e in ("N","S")})==50
dirs=["top","upper_right","right","lower_right","bottom","lower_left","left","upper_left"]
records=[]
for c in config:
    ident=c["id"]; i=int(ident)-505
    if not start<=int(ident)<=end:continue
    dest=target/"artworks"/ident
    dest.mkdir(parents=True,exist_ok=True)
    old=baseline/"artworks"/ident
    for p in old.iterdir():
        if p.is_file() and "-draft" not in p.name:
            shutil.copy2(p,dest/p.name)
            if p.name.endswith("-coastline.geojson") or p.name.endswith("-water.geojson"):shutil.copy2(p,source/p.name)
    c["physical_coastline_sha256"]=hashlib.sha256((source/(ident+"-"+c["slug"]+"-coastline.geojson")).read_bytes()).hexdigest()
    c["previous_artwork_sha256"]={}
    c["world_mineral_v2"]={}
    c["mineral_design"]={}
    c["chromatic_design"]={}
    for ei,e in enumerate(("N","S")):
        d=colour[ident][e]
        assert 4<=len(d["palette"])<=6
        m=json.loads((old/(ident+"-"+e+"-draft.json")).read_text())
        assert m["artwork_sha256"]==hashlib.sha256((old/(ident+"-"+e+"-draft.png")).read_bytes()).hexdigest()
        c["previous_artwork_sha256"][e]=m["artwork_sha256"]
        c["palettes"][e]=[d["palette"],d["background"],d["name"]]
        c["background_names"][e]=d["name"]+" background"
        c["color_families"][e]=d["name"]
        c["world_mineral_v2"][e]={"mode":d["field"],"angle_degrees":(i*137+ei*111+27)%360,"phase":(i*.83+ei*1.72)%6.28,"centre_x":(-.28 if (i+ei)%2 else .25),"centre_y":(-.22 if (i+ei)%3 else .31),"shade_floor":.70 if i%4!=3 else .61}
        az=(i*5+ei*3+1)%8
        c["lighting_design"][e]=dict(screen_direction=dirs[az],azimuth_degrees=45*az,elevation_degrees=32+(i*9+ei*13)%31,shadow_distance_px=8+(i+ei*3)%11)
    records.append(c)
(source/"geography-validation.json").write_text(json.dumps(records,ensure_ascii=False,indent=2)+"\n")
edition="bouvet-mineral-world-chromatic-20261227-v2"
pipe="data/collections/alphabet-000257-000308/rendering/render_world_mineral_v2.py"
subprocess.run([sys.executable,pipe,"--source",str(source),"--cache","terrain-cache","--edition-dir",edition,"--style","bouvet-original","--variable-lighting","--smooth-coast"],check=True)
for c in records:
    ident=c["id"]; dest=target/"artworks"/ident
    for e in ("N","S"):
        p=Path("public/drafts")/ident/edition/(ident+"-"+e+"-draft.png")
        m=json.loads(p.with_suffix(".json").read_text())
        assert Image.open(p).size==(2048,2048)
        assert m["artwork_sha256"]==hashlib.sha256(p.read_bytes()).hexdigest()
        assert m["artwork_sha256"]!=c["previous_artwork_sha256"][e]
        assert m["physical_coastline_sha256"]==c["physical_coastline_sha256"]
        assert m["coastal_rim_width_px"]==3.4 and m["land_coverage_fraction"]>=.995
        if ident=="000512":
            assert m["artistic_coastline_rounding"]["intersection_over_union"]>=.925
            c["artistic_coastline_rounding"]=m["artistic_coastline_rounding"]
        shutil.copy2(p,dest/p.name)
        shutil.copy2(p.with_suffix(".json"),dest/p.with_suffix(".json").name)
    # The per-island config reflects the new art; raw source geometry and OSM captures remain unchanged.
    (dest/(ident+"-"+c["slug"]+".json")).write_text(json.dumps(c,ensure_ascii=False,indent=2)+"\n")
(target/"review").mkdir(exist_ok=True)
(target/"review"/f"part-{start:06d}-{end:06d}.json").write_text(json.dumps(records,ensure_ascii=False,indent=2)+"\n")
print("Checked",len(records),"islands,",2*len(records),"new 2048px renders")
