"""Offline motion studio. Run from repository root with Pillow and ffmpeg."""
from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
from functools import lru_cache
from math import sin, cos, pi
import subprocess, time

@lru_cache(None)
def font(face,size):
    return ImageFont.truetype('C:/Windows/Fonts/'+face+'.ttf',size)

def render(k,h,t):
    bg,ink,accent,brand,lines=[
        ('#381913','#ffedcf','#ff8957','EMBER   /   COFFEE',['Slow mornings.','Deep roast.','Meet your latte.']),
        ('#143f38','#fffad3','#c6f452','ZEST   /   SODA',['Citrus calling.','Lime on ice.','Pour the fizz.']),
        ('#091322','#faf4e7','#e1b972','StambhaOne',['One offer.','One short video.','Promo Starter'])
    ][k]
    im=Image.new('RGB',(1080,h),bg)
    d=ImageDraw.Draw(im)
    def label(y,s,size,color=ink,face='arialbd',x=540):
        while font(face,size).getlength(s)>920:
            size-=1
        d.text((x,y),s,font=font(face,size),anchor='mm',fill=color)
    def dot(x,y,r,c):
        d.ellipse((x-r,y-r,x+r,y+r),fill=c)
    cy=h//2+12
    stage=min(2,int(t/5))
    shift=int(62*max(0,1-(t%5)*2)**2)
    label(cy-546,brand,42,accent)
    label(cy-427+shift,lines[stage],112,ink,'georgiai')
    for r in (307,328):
        d.ellipse((540-r,cy-r,540+r,cy+r),outline=accent,width=2)
    dot(540,cy,281,accent)
    for i in range(6):
        a=i*pi/3+t*.25
        dot(540+318*cos(a),cy+318*sin(a),7,ink)
    y=cy+int(14*sin(t*2))
    if k==0:
        for x in (475,540,605):
            d.line([(x+10*sin(j*.07-t*4+x),y-143-j) for j in range(100)],ink,7)
        d.ellipse((627,y-76,800,y+90),outline=bg,width=35)
        d.rounded_rectangle((365,y-113,697,y+166),88,ink)
        d.rectangle((365,y-113,697,y),ink)
        d.ellipse((365,y-145,697,y-80),ink)
        d.ellipse((380,y-132,682,y-89),bg)
        label(y+33,'ember',74,bg,'georgiab',531)
        d.ellipse((317,y+144,755,y+186),ink)
    elif k==1:
        d.rounded_rectangle((415,y-220,665,y+220),47,bg)
        for j in (-219,209):
            d.rounded_rectangle((441,y+j,639,y+j+11),5,ink)
        label(y-50,'ZEST',83,accent)
        label(y+25,'L I M E',32)
        for x,b,v in [(323,98,93),(742,-106,77)]:
            z=y+b+18*sin(t*3+x)
            dot(x,z,v,ink)
            for j in range(8):
                a=j*45+t*29
                d.pieslice((x-v+10,z-v+10,x+v-10,z+v-10),a,a+40,'#75ab32')
    else:
        d.rounded_rectangle((368,y-245,712,y+245),40,bg)
        d.rounded_rectangle((491,y-219,589,y-208),6,accent)
        d.polygon([(497,y-122),(497,y-9),(600,y-66)],accent)
        label(y+68,'₹1,499',86)
        label(y+153,'P I L O T',26,accent)
    label(cy+413,[
        ['A little pause','Espresso + milk','Order at the bar'],
        ['Fresh lime soda','Bright & bubbly','Ask for Zest'],
        ['15 seconds • Vertical','+ Feed & Story designs','Video + 2 designs']
    ][k][stage],65)
    label(cy+520,'PORTFOLIO   /   FICTIONAL CONCEPT' if k<2 else 'Email “STARTER” to stambhaoneofficial@gmail.com',36,accent)
    return im

if __name__=='__main__':
    for k,name in enumerate(('ember','zest','starter')):
        start=time.perf_counter()
        base=Path('apps/public-portal/public/starter' if k<2 else 'docs/launch-015')
        base.mkdir(parents=True,exist_ok=True)
        for h,suffix in [(1350,'feed'),(1920,'story')]:
            render(k,h,12).save(base/f'{name}-{suffix}.png')
        with subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','1080x1920','-r','24','-i','-','-c:v','libx264','-threads','4','-preset','veryfast','-crf','19','-pix_fmt','yuv420p','-movflags','+faststart',str(base/f'{name}.mp4')],stdin=subprocess.PIPE) as p:
            for i in range(360):
                p.stdin.write(render(k,1920,i/24).tobytes())
            p.stdin.close()
            if p.wait():
                raise RuntimeError(name)
        print(name,round(time.perf_counter()-start,2),flush=True)
