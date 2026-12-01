"""Reinforce only the coastal rim of the 52 reviewed Bouvet mineral drafts.
No new terrain fetch, no changes to geography, palette, interior relief or background.
"""
import hashlib,json,sys
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFont
from shapely.geometry import shape
from shapely.ops import transform
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.transform import from_bounds
from scipy.ndimage import distance_transform_edt
sys.path.insert(0,str(Path("data/collections/alphabet-000257-000308/rendering").resolve()))
from coastal_mask import smooth_coast,darkest
root=Path("data/collections/next-000419-000444/review")
configs=json.loads((root/"geography-validation.json").read_text())
assert len(configs)==26
for c in configs:
    ident=c["id"]; prefix=ident+"-"+c["slug"]
    coast=shape(json.loads((root/(prefix+"-coastline.geojson")).read_text()))
    water=shape(json.loads((root/(prefix+"-water.geojson")).read_text()))
    for e in ("N","S"):
        p=Path("public/drafts")/ident/"bouvet-mineral-20261201"/(ident+"-"+e+"-draft.png")
        mp=p.with_suffix(".json");m=json.loads(mp.read_text())
        old=hashlib.sha256(p.read_bytes()).hexdigest()
        assert old==m["artwork_sha256"] and m["coastal_rim_width_px"] in (1.8,3.2)
        proj=Transformer.from_crs("EPSG:4326",m["projection"],always_xy=True).transform
        g=transform(proj,coast);w=transform(proj,water)
        x0,y0,x1,y1=g.bounds;cx=(x0+x1)/2;cy=(y0+y1)/2;full=max(x1-x0,y1-y0)/.85
        bounds=(cx-full/2,cy-full/2,cx+full/2,cy+full/2)
        alpha=smooth_coast(g,bounds)
        if e=="S":alpha=alpha.rotate(180)
        a=np.asarray(alpha,dtype=np.float32)/255
        d=distance_transform_edt(a>=.5)
        # Opaque core, antialiased inner edge, within original land silhouette.
        strength=np.clip(3.4+.5-d,0,1)*a
        if not w.is_empty:
            wm=Image.fromarray(rasterize([(w,255)],out_shape=(2048,2048),transform=from_bounds(*bounds,2048,2048),dtype="uint8"))
            if e=="S":wm=wm.rotate(180)
            strength[np.asarray(wm)>0]=0
        mask=np.rint(strength*255).astype("uint8")
        with Image.open(p) as im:original=im.convert("RGB")
        colour=darkest(m["palette"])
        output=Image.composite(Image.new("RGB",original.size,colour),original,Image.fromarray(mask))
        before=np.asarray(original);after=np.asarray(output)
        changed=np.any(before!=after,axis=2)
        assert np.any(changed) and not np.any(changed & (mask==0))
        assert not np.any(changed & (d>4))
        output.save(p,dpi=(300,300),optimize=True)
        m.update(coastal_rim_width_px=3.4,coastal_rim_color=colour,coastal_rim_opacity=1.0,coastal_rim_revision="bouvet-reference-3.4px",previous_artwork_sha256=old,artwork_sha256=hashlib.sha256(p.read_bytes()).hexdigest(),coastal_rim_changed_pixels=int(changed.sum()))
        mp.write_text(json.dumps(m,ensure_ascii=False,indent=2)+"\n")
        print(ident,e,"rim pixels changed",int(changed.sum()),flush=True)
font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",15)
for start in range(0,len(configs),20):
    group=configs[start:start+20];w=210;h=246
    sheet=Image.new("RGB",(8*w,((len(group)*2+7)//8)*h),"#e6dfd0");draw=ImageDraw.Draw(sheet)
    for i,c in enumerate(group):
        for j,e in enumerate(("N","S")):
            p=Path("public/drafts")/c["id"]/"bouvet-mineral-20261201"/(c["id"]+"-"+e+"-draft.png")
            x,y=(i*2+j)%8*w,(i*2+j)//8*h
            with Image.open(p) as im:sheet.paste(im.convert("RGB").resize((w,w),Image.Resampling.LANCZOS),(x,y))
            label=c["id"]+" "+e+" · "+c["name"]
            while draw.textlength(label,font=font)>w-10:label=label[:-2]+"…"
            draw.text((x+5,y+w+8),label,font=font,fill="#103321")
    sheet.save(root/f"review-{start//20+1:02d}.jpg",quality=94)
