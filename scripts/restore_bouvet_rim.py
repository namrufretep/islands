"""Restore Bouvet's palette-dark coastline rim without changing relief or silhouettes.
The former 3 SVG pixels are scaled by 85/75 to the 2048 px artwork.
Use the exact archived physical coastline and original artwork projection.
"""
import argparse, hashlib, json, re
from pathlib import Path
import numpy as np
from PIL import Image
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.transform import from_bounds
from shapely.geometry import shape
from shapely.ops import transform as transform_shape

RIM_WIDTH=3*85/75
def darkest(palette):
    def luminance(color):
        rgb=[int(color[i:i+2],16)/255 for i in (1,3,5)]
        lin=[v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in rgb]
        return sum(a*b for a,b in zip(lin,(.2126,.7152,.0722)))
    return min(palette,key=luminance)
def outline_mask(coast,bounds,width_px=RIM_WIDTH,size=2048):
    meters_per_px=(bounds[2]-bounds[0])/size
    stroke=coast.boundary.buffer(meters_per_px*width_px/2,join_style=1)
    # Supersample only the stroke, then composite it onto the original pixels.
    scale=2
    raw=rasterize([(stroke,255)],out_shape=(size*scale,size*scale),transform=from_bounds(*bounds,size*scale,size*scale),dtype='uint8')
    return Image.fromarray(raw).resize((size,size),Image.Resampling.LANCZOS)
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--source',type=Path,default=Path('data/collections/next-000317-000418/review'))
    parser.add_argument('--stage',action='store_true',help='Update app preview paths after all pairs pass')
    args=parser.parse_args()
    configs=json.loads((args.source/'geography-validation.json').read_text())
    main=Path('src/main.js');source=main.read_text()
    editions=json.loads(re.search(r'const previewEditions=(.*?);',source).group(1))
    by_id={e['id']:e for e in editions}
    changed=[]
    for c in configs:
        ident=c['id'];prefix=ident+'-'+c['slug']
        geographic=shape(json.loads((args.source/(prefix+'-coastline.geojson')).read_text()))
        assert geographic.is_valid and not geographic.is_empty
        for direction in ('N','S'):
            entry=by_id[ident+'-'+direction]
            old=Path('public'+entry['image'])
            original=old if old.parent.name!='alphabet-chromatic-rim-20261130' else Path('public/drafts')/ident/'alphabet-chromatic-20261130'/old.name
            meta=json.loads(original.with_suffix('.json').read_text())
            assert hashlib.sha256(original.read_bytes()).hexdigest()==meta['artwork_sha256']
            coast=transform_shape(Transformer.from_crs('EPSG:4326',meta['projection'],always_xy=True).transform,geographic)
            mask=outline_mask(coast,meta['bounds_m'])
            if direction=='S':mask=mask.rotate(180)
            color=darkest(meta['palette'])
            with Image.open(original) as im:
                base=im.convert('RGB')
            assert base.size==(2048,2048)
            result=Image.composite(Image.new('RGB',base.size,color),base,mask)
            assert result.size==base.size
            # Pixel-identical everywhere outside the antialiased shoreline stroke.
            a=np.asarray(base);b=np.asarray(result);m=np.asarray(mask)
            assert np.array_equal(a[m==0],b[m==0])
            assert np.any(a!=b) and 0<np.count_nonzero(m)<2048*2048*.15
            out=Path('public/drafts')/ident/'alphabet-chromatic-rim-20261130'/original.name
            out.parent.mkdir(parents=True,exist_ok=True)
            result.save(out,dpi=(300,300),optimize=True)
            meta.update(coastal_rim={'width_px':RIM_WIDTH,'color':color,'source':'Exact physical coastline; Bouvet 3.8 scaled SVG stroke','original_artwork_sha256':meta['artwork_sha256']},artwork_sha256=hashlib.sha256(out.read_bytes()).hexdigest())
            out.with_suffix('.json').write_text(json.dumps(meta,ensure_ascii=False,indent=2)+'\n')
            entry['image']='/'+str(out.relative_to('public'))
            changed.append(entry['id'])
        print(ident,c['name'],'rim pair verified',flush=True)
    assert len(changed)==len(configs)*2 and len(set(changed))==len(changed)
    if args.stage:
        source=re.sub(r'const previewEditions=.*?;',lambda _: 'const previewEditions='+json.dumps(editions,ensure_ascii=False,separators=(',',':'))+';',source,count=1)
        main.write_text(source)
    print('Versioned rim editions:',len(changed),flush=True)
if __name__=='__main__':main()
