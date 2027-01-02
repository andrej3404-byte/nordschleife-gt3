import numpy as np,json,base64,math,pickle,os,sys
from PIL import Image,ImageDraw,ImageFont
import scipy.ndimage as nd
A='/home/user/nordschleife/assets/';D=A+'tex/';rng=np.random.default_rng(6)
# --- hedge: hundreds of real scanned twigs of the shrubs laid over each other until no gap is left
V=json.load(open(A+'veg.json'));at=Image.open(A+'veg/near_a.webp').convert('RGBA');S=1024;W=at.width
def cards(k): c=np.frombuffer(base64.b64decode(V['models'][k]['cards']),np.float32).reshape(-1,18);u=np.unique(np.round(c[:,14:18],4),axis=0);return [(int(a*W),int(b*W),int((a+w)*W),int((b+h)*W)) for a,b,w,h in u]
C=cards(5)+cards(8);C=[at.crop(r) for r in C if (r[2]-r[0])>40];print(len(C),'twigs',C[0].size)
col=np.zeros((S,S,3));z=np.zeros((S,S));al=np.zeros((S,S));n=1000
for i in range(n):
    t=C[rng.integers(len(C))];s=rng.uniform(170,300)/max(t.size);t=t.resize((max(8,int(t.width*s)),max(8,int(t.height*s))),Image.LANCZOS).rotate(rng.uniform(0,360),expand=True,resample=Image.BICUBIC);a=np.asarray(t).astype(float)/255;h,w=a.shape[:2];m=a[...,3]>.45;y=(rng.integers(S)+np.arange(h))%S;x=(rng.integers(S)+np.arange(w))%S;yy,xx=np.ix_(y,x);dep=i/n;r=np.hypot((np.arange(h)-h/2)[:,None]/h,(np.arange(w)-w/2)[None]/w);hh=dep+.10*(1-2*r);q=m;cc=a[...,:3]*(.35+.65*dep)
    c0=col[yy,xx];c0[q]=cc[q];col[yy,xx]=c0;z0=z[yy,xx];z0[q]=hh[q];z[yy,xx]=z0
    if i>n*.72: a0=al[yy,xx];a0[q]=1;al[yy,xx]=a0
lin=lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4);srgb=lambda c:np.where(c<=.0031308,c*12.92,1.055*np.clip(c,0,1)**(1/2.4)-.055)
col=lin(col);col*=np.array([.050,.078,.022])/col.mean((0,1));Image.fromarray((np.dstack([srgb(col),al])*255).astype(np.uint8),'RGBA').save(D+'p_hedge.webp',quality=84,method=6,exact=True)
zz=nd.gaussian_filter(z,1.2,mode='wrap')*26;gx=-nd.sobel(zz,1,mode='wrap')/8;gy=nd.sobel(zz,0,mode='wrap')/8;k=1/np.sqrt(1+gx**2+gy**2);ao=np.clip(.35+.9*(z-nd.gaussian_filter(z,14,mode='wrap'))*2+.45,.25,1);im=np.dstack([gx*k*.5+.5,gy*k*.5+.5,np.full((S,S),.5),ao]);Image.fromarray((np.clip(im,0,1)*255).astype(np.uint8),'RGBA').resize((512,512),Image.LANCZOS).save(D+'p_hedge_n.webp',quality=86,method=6,exact=True)
# --- road signs, drawn to the geometry of the regulations, 4x oversampled
F={f:f'/usr/share/fonts' for f in()};import glob;ff={f.split('/')[-1]:f for f in glob.glob('/usr/share/fonts/**/*.ttf',recursive=True)};DIN=ff.get('FreeSansBold.ttf');N=256;Q=4;M=N*Q;RED='#c1121c';BLUE='#154889';YEL='#f7ba0b';WH='#f4f4f0';BK='#14130f';sheet=Image.new('RGB',(2048,1024),'#8b8f92')
def cell(i,f): im=Image.new('RGB',(M,M),'#8b8f92');f(ImageDraw.Draw(im),im);sheet.paste(im.resize((N,N),Image.LANCZOS),((i%8)*N,i//8*N))
c=M/2;P=lambda *a:[(c+x*c,c+y*c) for x,y in a]
def tx(d,s,size,y=0,fill=BK,w=None): f=ImageFont.truetype(DIN,int(size*c));b=f.getbbox(s);d.text((c-(b[0]+b[2])/2,c+y*c-(b[1]+b[3])/2),s,font=f,fill=fill)
def tri(d,up=True,k=1.,f=RED): s=1 if up else -1;d.polygon(P((0,-.95*s*k),(.95*k,.72*s*k+(0)),(-.95*k,.72*s*k)),fill=f)
def warn(sym): 
    def g(d,im): d.rectangle((0,0,M,M),fill=RED);d.polygon(P((0,-.60),(.66,.52),(-.66,.52)),fill=WH);sym(d)
    return g
def ring(s,sz=.80,fill=WH,line=RED):
    def g(d,im): d.rectangle((0,0,M,M),fill=line);d.ellipse(P((-.78,-.78),(.78,.78))[0]+P((-.78,-.78),(.78,.78))[1],fill=fill);tx(d,s,sz) if s else None
    return g
def giveway(d,im): d.rectangle((0,0,M,M),fill=RED);d.polygon(P((0,.56),(.64,-.50),(-.64,-.50)),fill=WH)
cell(0,giveway)
def stop(d,im): d.rectangle((0,0,M,M),fill=WH);a=[(.92*math.cos(math.pi/8+k*math.pi/4),.92*math.sin(math.pi/8+k*math.pi/4)) for k in range(8)];d.polygon(P(*a),fill=RED);tx(d,'STOP',.62,fill=WH)
cell(1,stop)
def prio(d,im): d.rectangle((0,0,M,M),fill=BK);d.polygon(P((0,-.94),(.94,0),(0,.94),(-.94,0)),fill=WH);d.polygon(P((0,-.62),(.62,0),(0,.62),(-.62,0)),fill=YEL)
cell(2,prio);cell(3,warn(lambda d:(d.polygon(P((0,-.34),(.13,-.1),(.05,-.1),(.05,.42),(-.05,.42),(-.05,-.1),(-.13,-.1)),fill=BK),d.rectangle(P((-.26,.13),(.26,.19))[0]+P((-.26,.13),(.26,.19))[1],fill=BK))))
for i,s in((4,'30'),(5,'50'),(6,'70'),(7,'100')): cell(i,ring(s,.92 if len(s)<3 else .66))
def bend(k): return warn(lambda d:(d.line(P((.10*k,.42),(.10*k,.12),(-.02*k,-.02),(-.16*k,-.14)),fill=BK,width=int(.11*c),joint='curve'),d.polygon(P((-.30*k,-.26),(-.06*k,-.24),(-.24*k,-.02)),fill=BK)))
cell(8,bend(1));cell(9,bend(-1))
def nostop(d,im): ring('',fill=BLUE)(d,im);d.line(P((-.56,-.56),(.56,.56)),fill=RED,width=int(.17*c));d.line(P((-.56,.56),(.56,-.56)),fill=RED,width=int(.17*c))
def nopark(d,im): ring('',fill=BLUE)(d,im);d.line(P((-.56,-.56),(.56,.56)),fill=RED,width=int(.17*c))
cell(10,nostop);cell(11,nopark);cell(12,lambda d,im:(d.rectangle((0,0,M,M),fill=BLUE),d.rounded_rectangle((M*.03,M*.03,M*.97,M*.97),M*.06,outline=WH,width=int(M*.02)),tx(d,'P',1.25,fill=WH)))
def man(d,k=1,fill=BK): d.ellipse(P((-.05,-.44),(.07,-.32))[0]+P((-.05,-.44),(.07,-.32))[1],fill=fill);d.line(P((.01,-.28),(-.02,.06)),fill=fill,width=int(.13*c));d.line(P((-.02,.04),(.16,.24),(.18,.44)),fill=fill,width=int(.07*c),joint='curve');d.line(P((-.02,.04),(-.13,.26),(-.25,.42)),fill=fill,width=int(.07*c),joint='curve');d.line(P((0,-.24),(.17,-.06)),fill=fill,width=int(.05*c));d.line(P((0,-.24),(-.18,-.04)),fill=fill,width=int(.05*c))
cell(13,lambda d,im:(d.rectangle((0,0,M,M),fill=BLUE),d.polygon(P((0,-.74),(.78,.66),(-.78,.66)),fill=WH),man(d),[d.rectangle(P((x,.47),(x+.13,.60))[0]+P((x,.47),(x+.13,.60))[1],fill=BK) for x in np.arange(-.52,.5,.24)]))
cell(14,lambda d,im:(d.rectangle((0,0,M,M),fill='#00703c'),d.ellipse(P((-.78,-.78),(.78,.78))[0]+P((-.78,-.78),(.78,.78))[1],fill=YEL),tx(d,'H',1.12,fill='#00703c')))
cell(15,warn(lambda d:(d.polygon(P((-.07,-.30),(.07,-.30),(.045,.18),(-.045,.18)),fill=BK),d.ellipse(P((-.065,.26),(.065,.39))[0]+P((-.065,.26),(.065,.39))[1],fill=BK))));cell(16,lambda d,im:(d.rectangle((0,0,M,M),fill=RED),d.rectangle(P((-.62,-.14),(.62,.14))[0]+P((-.62,-.14),(.62,.14))[1],fill=WH)))
def deer(d): d.polygon(P((-.30,.10),(-.20,-.06),(.06,-.10),(.16,-.26),(.30,-.28),(.34,-.20),(.22,-.14),(.14,.06),(.02,.12),(-.16,.14)),fill=BK);[d.line(P(*q),fill=BK,width=int(.035*c)) for q in(((-.26,.08),(-.42,.24),(-.50,.20)),((-.18,.10),(-.24,.34),(-.34,.40)),((.06,.08),(.24,.20),(.20,.34)),((.10,.04),(.34,.10),(.42,.02)),((.20,-.26),(.16,-.40),(.24,-.46)),((.24,-.27),(.28,-.42)))]
cell(17,warn(deer));cell(18,lambda d,im:(ring('')(d,im),[(d.rounded_rectangle(P((x-.24,-.04),(x+.24,.22))[0]+P((x-.24,-.04),(x+.24,.22))[1],.05*c,fill=f),d.polygon(P((x-.16,-.03),(x-.10,-.20),(x+.10,-.20),(x+.16,-.03)),fill=f),d.ellipse(P((x-.20,.16),(x-.08,.30))[0]+P((x-.20,.16),(x-.08,.30))[1],fill=f),d.ellipse(P((x+.08,.16),(x+.20,.30))[0]+P((x+.08,.16),(x+.20,.30))[1],fill=f)) for x,f in((-.29,RED),(.29,BK))]))
cell(19,lambda d,im:(d.rectangle((0,0,M,M),fill=WH),tx(d,'30',.8),d.line(P((-.7,.7),(.7,-.7)),fill=BK,width=int(.06*c))))
def chev(k):
    def g(d,im):
        d.rectangle((0,0,M,M),fill=WH)
        for x in(-1.0,-.1,.8): d.polygon(P((x*k,-1),((x+.45)*k,-1),((x+.95)*k,0),((x+.45)*k,1),(x*k,1),((x+.5)*k,0)),fill=RED)
    return g
cell(20,chev(1));cell(21,chev(-1))
def board(d,im): d.rectangle((0,0,M,M),fill='#e9e4d2');mp=Image.open(D+'l_map.webp').convert('RGB').crop((1100,1300,2500,2500)).resize((int(M*.62),int(M*.72)));im.paste(mp,(int(M*.05),int(M*.22)));tx(d,'Rund um die Nürburg',.17,-.78);[d.rectangle((M*.71,M*(.24+.05*i),M*(.80+.13*((i*7)%3)/2),M*(.255+.05*i)),fill='#555') for i in range(13)]
cell(22,board);cell(23,lambda d,im:(d.rectangle((0,0,M,M),fill='#f3c500'),tx(d,'Post',.5,-.35)));cell(24,lambda d,im:(d.rectangle((0,0,M,M),fill=WH),tx(d,'Glas',.5)));sheet.save(D+'p_sign.webp',quality=90,method=6)
# --- place names
P_=pickle.load(open('roam/props.pkl','rb'));PL={p[0]:p for p in P_['PL']};T=Image.new('RGB',(2048,2048),YEL);d=ImageDraw.Draw(T);fb=lambda s:ImageFont.truetype(DIN,s);R=[];nt=np_=0
def fit(s,wd,mx):
    z=mx
    while fb(z).getlength(s)>wd and z>10: z-=1
    return fb(z)
for k,a,b in P_['cells']:
    if k<2:
        x,y,w,h=(nt%9)*227,nt//9*150,227,150;nt+=1;d.rectangle((x,y,x+w-1,y+h-1),fill=YEL);d.rounded_rectangle((x+4,y+4,x+w-5,y+h-5),8,outline=BK,width=4);f=fit(a,w-34,42);d.text((x+w/2,y+h*(.40 if k==0 else .5)),a,font=f,fill=BK,anchor='mm')
        if k==0: d.text((x+w/2,y+h*.68),('Stadt' if a=='Adenau' else 'Verbandsgemeinde Adenau'),font=fit('Verbandsgemeinde Adenau',w-40,17),fill=BK,anchor='mm');d.text((x+w/2,y+h*.82),'Landkreis Ahrweiler',font=fit('Landkreis Ahrweiler',w-60,17),fill=BK,anchor='mm')
        else: d.line((x+12,y+h-12,x+w-12,y+12),fill=RED,width=8)
    else:
        x,y,w,h=(np_%5)*409,1364+np_//5*80,409,80;np_+=1;d.rectangle((x,y,x+w-1,y+h-1),fill=YEL);d.line((x+6,y+5,x+w-60,y+5,x+w-10,y+h/2,x+w-60,y+h-6,x+6,y+h-6,x+6,y+5),fill=BK,width=4);d.text((x+26,y+h/2),a,font=fit(a,w-165,46),fill=BK,anchor='lm');d.text((x+w-66,y+h/2),b,font=fb(40),fill=BK,anchor='rm')
    R.append([x+1,y+1,w-2,h-2])
T.save(D+'p_text.webp',quality=90,method=6);json.dump(R,open('roam/cells.json','w'));print(nt,np_,[os.path.getsize(D+n+'.webp')>>10 for n in('p_hedge','p_hedge_n','p_sign','p_text')]);o=Image.new('RGB',(1500,1000));o.paste(sheet.resize((1000,500)),(0,0));o.paste(T.resize((500,500)),(1000,0));h=Image.open(D+'p_hedge.webp').convert('RGB');o.paste(h.resize((500,500)),(0,500));o.paste(T.crop((0,0,1000,500)),(500,500));o.save('shots/sheet.png')
