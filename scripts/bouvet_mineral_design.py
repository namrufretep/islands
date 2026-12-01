"""Restrained mineral palettes inspired by original Bouvetøya.
3–6 island pigment stops plus one distinct background = at most seven.
Hue follows a narrow mineral range, never a competing spatial rainbow field.
"""
import colorsys
# 52 distinct, deliberately curated screen backgrounds, alternating dark/light.
BACKGROUNDS="""#cedbdb #252630 #d5c7b1 #243b3a #c9c4ce #4b3038 #abb8ad #182a39
#eee3d7 #54483a #b8c5d5 #2b3a28 #d8c6c2 #1e2731 #b0a49a #665a70
#e4e6d9 #353c47 #8c9f9e #3b2526 #d2d2bd #263c4d #c1a8a0 #1b312a
#d3d9e3 #524430 #eee8df #30363c #b4a1b9 #26302e #d1bc99 #42354c
#bacfc5 #1e243b #d9cdbf #544743 #a9bacd #2c423b #e1d6e5 #3c3031
#c2b9a2 #152c39 #d6e1d5 #4b3b56 #a3a4a8 #413c2c #e4d7bf #29384a
#b9ccce #533b2e #dfc3bb #202d35""".split()
# base hue, hue drift across a gradient, saturation, low/high luminosity, name.
PROFILES=[
(186,10,.36,.19,.80,"Glacial turquoise"),(27,8,.25,.19,.72,"Volcanic ash"),
(35,12,.28,.43,.89,"Limestone"),(212,-12,.27,.12,.49,"Midnight slate"),
(350,12,.26,.23,.70,"Rose quartz"),(105,-20,.19,.28,.80,"Lichen"),
(230,13,.30,.24,.77,"Blue shale"),(39,-13,.43,.27,.78,"Amber"),
(0,0,.03,.44,.92,"Pale marble"),(270,16,.22,.11,.45,"Smoky amethyst"),
(155,12,.34,.18,.72,"Jade"),(19,12,.35,.21,.76,"Copper stone"),
(195,-15,.16,.28,.80,"Silver mist"),(32,10,.16,.57,.93,"Ivory"),
(6,-12,.30,.13,.53,"Garnet"),(82,15,.20,.27,.71,"Olive serpentine"),
(218,8,.31,.16,.64,"Lapis dusk"),(316,-16,.18,.32,.82,"Mauve stone"),
(24,18,.27,.33,.84,"Sandstone"),(169,17,.21,.12,.53,"Deep soapstone"),
(0,0,.04,.16,.58,"Graphite"),(202,-8,.29,.45,.90,"Glacier blue"),
(52,-12,.29,.30,.77,"Ochre"),(280,-12,.15,.22,.63,"Violet ash"),
(142,12,.22,.47,.87,"Pale celadon"),(15,-8,.24,.10,.46,"Dark jasper")]
COUNTS=(3,4,3,5,4,6,3,4,5,3,4,3,6)
DIRECTIONS=["top","upper_right","right","lower_right","bottom","lower_left","left","upper_left"]
def design(i,e):
    j=2*i+e
    # Scramble profile order so neighbouring works are not siblings in hue.
    h,drift,s,lo,hi,name=PROFILES[(j*11+j//26*3)%len(PROFILES)]
    n=COUNTS[j%len(COUNTS)]
    palette=[]
    for k in range(n):
        t=k/(n-1)
        hue=(h+drift*t+((j//26)*5))%360
        sat=s*(1-.28*t)
        lum=lo+(hi-lo)*t
        palette.append("#"+"".join(f"{round(v*255):02x}" for v in colorsys.hls_to_rgb(hue/360,lum,sat)))
    az=(i*3+e*5)%8
    return [palette,BACKGROUNDS[j],name],name,dict(screen_direction=DIRECTIONS[az],azimuth_degrees=45*az,elevation_degrees=39+j%16,shadow_distance_px=8+j%8)
assert len(BACKGROUNDS)==len(set(BACKGROUNDS))==52
assert all(3<=len(design(i,e)[0][0])<=6 for i in range(26) for e in range(2))
