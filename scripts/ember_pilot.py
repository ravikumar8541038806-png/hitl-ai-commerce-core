"""Private narrated proof. Run from repo root after preparing the three voice takes."""
from starter import render,font
from PIL import ImageDraw
from pathlib import Path
import subprocess, numpy as np, wave, tempfile

root=Path('docs/launch-015')
subs=[("There's something special","about the first coffee of the day."),
      ("A rich aroma","and velvety milk foam."),
      ("Try our latte today","at Ember Café.")]
with tempfile.TemporaryDirectory() as temp:
    bed=Path(temp)/'bed.wav'
    t=np.arange(24000*15)/24000
    signal=np.zeros_like(t)
    for i,chord in enumerate([(130.81,196,246.94,329.63),(110,164.81,261.63,392),(87.31,174.61,220,329.63),(98,196,293.66,392),(130.81,196,246.94,523.25)]):
        for j,f in enumerate(chord):
            x=np.maximum(t-3*i-j*.26,0)
            signal+=.043*(1-np.exp(-65*x))*np.exp(-1.2*x)*np.sin(2*np.pi*f*x)
    with wave.open(str(bed),'wb') as w:
        w.setparams((1,2,24000,0,'NONE','NONE'))
        w.writeframes((signal*32767).astype('<i2').tobytes())
    args=['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s','1080x1920','-r','24','-i','-']
    for take in ['one','two','three']:
        args+=['-i',str(root/(take+'.mp3'))]
    mix='[1:a]adelay=450[a];[2:a]adelay=5350[b];[3:a]adelay=10250[c];[a][b][c][4:a]amix=inputs=4:normalize=0,alimiter=limit=0.89:level=false,afade=t=out:st=14.65:d=0.35[out]'
    args+=['-i',str(bed),'-filter_complex',mix,'-map','0:v','-map','[out]','-c:v','libx264','-preset','veryfast','-threads','4','-crf','17','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-movflags','+faststart',str(root/'Ember-Hindi.mp4')]
    with subprocess.Popen(args,stdin=subprocess.PIPE) as p:
        for n in range(360):
            sec=n/24
            scene=n//120
            im=render(0,1920,sec)
            d=ImageDraw.Draw(im)
            d.rectangle((0,1320,1080,1600),'#381913')
            for j,line in enumerate(subs[scene]):
                d.text((540,1378+62*j),line,font=font('arialbd',52),anchor='mm',fill='#ffedcf')
            d.text((540,1560),'FICTIONAL CONCEPT    /    STAMBHAONE',font=font('arialbd',30),anchor='mm',fill='#ff8957')
            d.line((120,1620,120+840*n/359,1620),'#ff8957',4)
            for cut in [5,10]:
                if abs(sec-cut)<.32:
                    x=int(1080*(sec-cut)/.32)
                    d.polygon([(x*2-1120,0),(x*2+1120,0),(x*2+1000,1920),(x*2-1240,1920)],'#ff8957')
            p.stdin.write(im.tobytes())
        p.stdin.close()
        if p.wait():
            raise RuntimeError('Encode failed')
