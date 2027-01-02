import numpy as np,os,glob
from PIL import Image
import scipy.ndimage as nd
DL='/tmp/claude-0/s/004420241866/scratchpad/dl/';D='/home/user/nordschleife/assets/tex/'
def F(n,k): return glob.glob(DL+f'zuujis-cc0_polyhaven-textures-*/{n}/1k/{n}_{k}_1k.jpg')[0]
I=lambda f,s,m='RGB':np.asarray(Image.open(f).convert(m).resize((s,s),Image.LANCZOS)).astype(float)/255
lin=lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4);srgb=lambda c:np.where(c<=.0031308,c*12.92,1.055*np.clip(c,0,1)**(1/2.4)-.055)
def go(out,n,mean,sat=1.,s=1024,sn=512,gain=1.,q=86,flat=.5):
    c=lin(I(F(n,'diff'),s));l=c.mean(2,keepdims=True);c=l+(c-l)*sat;lo=np.dstack([nd.gaussian_filter(c[...,k],s/9,mode='wrap') for k in range(3)]);c=c*(1-flat)+c/np.maximum(lo,1e-3)*lo.mean((0,1))*flat;c*=np.array(mean)/c.mean((0,1));Image.fromarray((srgb(np.clip(c,0,1))*255+.5).astype(np.uint8)).save(D+out+'.webp',quality=q,method=6)
    nr=I(F(n,'nor_gl'),sn);r=I(F(n,'rough'),sn,'L')
    try: a=I(F(n,'ao'),sn,'L')
    except IndexError: a=np.ones((sn,sn))
    nr=nr[...,:2]-.5;nr-=nr.mean((0,1));nr=np.clip(nr*gain+.5,0,1);r=np.clip(r-r.mean()+.5,0,1);a=np.clip(a/np.percentile(a,90),.2,1);Image.fromarray((np.dstack([nr,r,a])*255+.5).astype(np.uint8),'RGBA').save(D+out+'_n.webp',quality=88,method=6,exact=True,alpha_quality=85);print(out,os.path.getsize(D+out+'.webp')>>10,os.path.getsize(D+out+'_n.webp')>>10,'KB',end=' | ')
if __name__=='__main__':
    go('l_slab','pavement_01',[.235,.228,.215],.35);go('l_court','rectangular_paving',[.175,.168,.158],.35);go('l_cobble','cobblestone_square',[.19,.18,.165],.7);go('l_track','rocky_trail',[.185,.160,.125],.8,gain=.8);go('l_soil','farm_soil',[.110,.077,.050],.85);go('l_stub','withered_grass',[.30,.235,.125],1.2)
