# Sheets from the stills of test/aal.mjs: before and after beside each other with what the survey says. python3 test/aalsheet.py OUT.jpg view names,comma dirA dirB ...   (dirs under shots/aal)
import sys,json,textwrap
from PIL import Image,ImageDraw,ImageFont
out,view,names,*dirs=sys.argv[1:];T={s['n']:s['t'] for s in json.load(open('test/aalspots.json'))};names=list(T) if names=='all' else names.split(',');P=view[0]=='p';w,h=(414,900) if P else (900,414);F=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',14)
cols=2 if P else 1;cw=w*len(dirs)+8;tx=78;rows=-(-len(names)//cols);S=Image.new('RGB',(cw*cols,rows*(h+tx)),(24,26,28));D=ImageDraw.Draw(S)
for i,n in enumerate(names):
    x0=(i%cols)*cw;y0=(i//cols)*(h+tx)
    for k,t in enumerate(textwrap.wrap(n.upper()+'  '+T[n],int(cw/7.6))[:4]): D.text((x0+4,y0+3+k*18),t,fill=(235,225,190),font=F)
    for j,d in enumerate(dirs):
        try: S.paste(Image.open(f'shots/aal/{d}/{n}-{view}.jpg').resize((w,h),Image.LANCZOS),(x0+j*w,y0+tx));D.text((x0+j*w+6,y0+tx+4),d,fill=(255,255,0),font=F)
        except Exception as e: D.text((x0+j*w+6,y0+tx+40),str(e)[:60],fill=(255,80,80),font=F)
S.save(out,quality=86);print(out,S.size)
