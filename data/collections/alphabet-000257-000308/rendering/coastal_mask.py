"""Antialiased artistic coast; retain original physical geometry separately."""
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, distance_transform_edt, label
from rasterio.features import rasterize
from rasterio.transform import from_bounds
SIZE=2048
def smooth_coast(geometry,bounds,size=SIZE,supersample=4,sigma=4.0,max_shift=6.0):
    if geometry.is_empty: return Image.new('L',(size,size),0)
    n=size*supersample
    raw=rasterize([(geometry,255)],out_shape=(n,n),transform=from_bounds(*bounds,n,n),dtype='uint8')
    fractional=np.asarray(Image.fromarray(raw).resize((size,size),Image.Resampling.BOX),dtype=np.float32)/255
    del raw
    original=fractional>=.5
    field=gaussian_filter(fractional,sigma)
    signed=(distance_transform_edt(original)-distance_transform_edt(~original)).astype(np.float32)
    transition=np.clip((field-.5)*sigma*2.5+.5,0,1)
    transition[signed>max_shift]=1
    transition[signed<-max_shift]=0
    candidate=transition>=.5
    if abs(float(transition.sum())-float(fractional.sum()))/max(float(fractional.sum()),1)>.01 or label(original)[1]!=label(candidate)[1] or label(~original)[1]!=label(~candidate)[1]:
        transition=fractional
    return Image.fromarray(np.rint(transition*255).astype('uint8'))
def inner_rim(alpha,width=1.8,opacity=.70):
    a=np.asarray(alpha,dtype=np.float32)/255
    d=distance_transform_edt(a>=.5)
    strength=np.clip((width+.5-d)/width,0,1)*a*opacity
    return Image.fromarray(np.rint(strength*255).astype('uint8'))
def darkest(palette):
    def lum(c):
        v=np.array([int(c[i:i+2],16) for i in (1,3,5)])/255
        return float(np.dot(np.where(v<=.04045,v/12.92,((v+.055)/1.055)**2.4),[.2126,.7152,.0722]))
    return min(palette,key=lum)
