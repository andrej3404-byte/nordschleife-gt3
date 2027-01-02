import warnings;warnings.filterwarnings('ignore')
import numpy as np,pickle,cv2,shapely,json,base64,subprocess,sys,time;sys.path.insert(0,'roam');from geo import *;from PIL import Image;from scipy.ndimage import gaussian_filter as gf
t0=time.time();AW,AH=4096,3492;px=NX*TS/AW;W2,H2=AW*2,AH*2;S=W2/(NX*TS);Sz=H2/(NZ*TS)
lin=lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4).astype(np.float32);srgb=lambda c:np.where(c<=.0031308,c*12.92,1.055*np.clip(c,0,1)**(1/2.4)-.055)
Z=pickle.load(open('roam/plan.pkl','rb'))['Z'];TH=pickle.load(open('roam/things.pkl','rb'))
# the real aerial photo, laid flat
subprocess.run(['node','roam/dumpuv.mjs'],check=True);ph=np.zeros((AH,AW,3),np.float32);cov=np.zeros((AH,AW),np.float32)
for n in('far','00','01','10','11'):
    d=np.fromfile(f'roam/circ/uv_{n}.f32',np.float32).reshape(-1,5);ix=np.arange(len(d)).reshape(-1,3);U=np.full((AH,AW),np.nan,np.float32);V=U.copy();P=d[:,[0,2]].astype(float)*[1,NX*TS/AW/(NZ*TS/AH)];x0=X0;r=px
    P=np.c_[(d[:,0]-X0)/(NX*TS)*AW,(d[:,2]-Z0)/(NZ*TS)*AH].astype(float);raster(P,ix,d[:,3].astype(float),U,0.,0.,1.);raster(P,ix,d[:,4].astype(float),V,0.,0.,1.);im=lin(np.asarray(Image.open(f'/home/user/nordschleife/assets/tex/terrain_photo_{n}.webp').convert('RGB')).astype(np.float32)/255);h,w=im.shape[:2];ok=~np.isnan(U);s=cv2.remap(im,np.nan_to_num(U%1)*w-.5,np.nan_to_num(V%1)*h-.5,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE);ph[ok]=s[ok];cov[ok]=1
print('photo covers',cov.mean().round(3),round(time.time()-t0),'s');cv2.imwrite('shots/photo.jpg',(srgb(cv2.resize(ph,(1400,1194),interpolation=cv2.INTER_AREA))[...,::-1]*255).astype(np.uint8))
C=np.zeros((H2,W2,3),np.float32);C[:]=(.090,.118,.030);rng=np.random.default_rng(5)
def fill(g,c,im=C):
    for q in shapely.get_parts(shapely.get_parts(g)):
        if q.geom_type!='Polygon' or q.is_empty: continue
        f=lambda r:np.ascontiguousarray(((shapely.get_coordinates(r)-[X0,Z0])*[S,Sz]*16).round().astype(np.int32)).reshape(-1,1,2);cv2.fillPoly(im,[f(q.exterior)]+[f(r) for r in q.interiors],[float(v) for v in c],cv2.LINE_8,4)
kinds={};
for n,(k,g) in enumerate(TH['fields']):
    h=(n*2654435761%2**32)/2**32;c=np.array((.090,.118,.030) if k=='meadow' else (.110,.077,.050) if h<.3 else (.26,.205,.105) if h<.58 else (.075,.125,.022))*(.85+.3*((h*17)%1));fill(g,c)
fill(Z['scrub'],(.070,.090,.028));fill(Z['lawn'],(.085,.112,.032));fill(Z['mown'],(.082,.125,.030));fill(Z['pitch'],(.07,.13,.028));fill(Z['forest'],(.030,.045,.014));fill(Z['water'],(.03,.045,.04));fill(Z['track'],(.165,.145,.11));fill(Z['yard'],(.19,.185,.175));fill(Z['park'],(.13,.13,.13))
ln_=np.fromfile('roam/circ/line.f32',np.float32).reshape(-1,9);tl_=shapely.LineString(np.r_[ln_[::4,[0,2]],ln_[:1,[0,2]]].astype(float))
for k,c in dict(court=(.175,.168,.158),foot=(.2,.19,.18),dw_grav=(.18,.16,.12),dw_asph=(.12,.12,.12),dw_pave=(.17,.155,.15),walk=(.22,.215,.2),kerb=(.3,.3,.29),grav=(.18,.16,.125),pave=(.19,.18,.165),asph=(.085,.086,.090),hole=(.075,.1,.03)).items(): fill(Z[k],c)
fill(tl_.buffer(4.6),(.085,.086,.09))
C=cv2.resize(C,(AW,AH),interpolation=cv2.INTER_AREA);L=lambda a:a@np.array([.3,.6,.1],np.float32);w=gf(cov,3)[...,None];lo=cv2.GaussianBlur(ph,(0,0),30);ratio=np.clip(ph/np.maximum(lo,1e-3),.45,2.)
tone=np.clip(cv2.GaussianBlur(ph,(0,0),1)/np.maximum(L(cv2.GaussianBlur(ph,(0,0),60))[...,None],1e-3),0,4);n1=sum(a*cv2.resize(rng.normal(size=(AH//k+2,AW//k+2)).astype(np.float32),(AW,AH),interpolation=cv2.INTER_CUBIC) for k,a in((2,.05),(7,.06),(24,.05)))
hard=np.zeros((H2,W2),np.float32);[fill(Z[k],(1.,),hard) for k in('asph','yard','park','walk','court')];hard=cv2.resize(hard,(AW,AH),interpolation=cv2.INTER_AREA)[...,None];O=C*(1-w*(1-hard)*.8)+C*ratio*(w*(1-hard)*.8);O*=(1+n1)[...,None];Image.fromarray((srgb(np.clip(O,0,1))*255+.5).astype(np.uint8)).save('/home/user/nordschleife/assets/tex/l_map.webp',quality=82,method=5)
cv2.imwrite('shots/atlas.jpg',cv2.resize((srgb(np.clip(O,0,1))[...,::-1]*255).astype(np.uint8),(1400,1194),interpolation=cv2.INTER_AREA));import os;print('map KB',os.path.getsize('/home/user/nordschleife/assets/tex/l_map.webp')>>10,round(time.time()-t0),'s')
