from pathlib import Path
import json
from PIL import Image,ImageDraw,ImageFont
root=Path("data/collections/next-000475-000504")
for result in root.glob("batch-*/result.json"):
    group=json.loads(result.read_text())["completed"]
    if not group:continue
    w,h=256,286
    sheet=Image.new("RGB",(6*w,((len(group)*2+5)//6)*h),"#ddd8d0")
    draw=ImageDraw.Draw(sheet)
    font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",14)
    for i,c in enumerate(group):
        for j,e in enumerate(("N","S")):
            path=Path("public/drafts")/c["id"]/"bouvet-mineral-composed-bold-20261201"/(c["id"]+"-"+e+"-draft.png")
            x,y=(i*2+j)%6*w,(i*2+j)//6*h
            with Image.open(path) as im:sheet.paste(im.convert("RGB").resize((w,w),Image.Resampling.LANCZOS),(x,y))
            draw.text((x+4,y+w+4),c["id"]+" "+e+" "+c["name"][:26],font=font,fill="#183329")
    sheet.save(result.parent/"contact-sheet.jpg",quality=94)
