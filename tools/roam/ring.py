# the land beyond the map: 36 km across, so that no horizon ever ends. Heights from the open elevation tiles, colours from a Sentinel-2 summer picture
import os,sys,json,time,io;os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',GDAL_HTTP_TIMEOUT='25')
import numpy as np;sys.path.insert(0,'roam');from geo import *;from pk import pack,nrm;import rasterio,cv2;from rasterio.windows import from_bounds;from PIL import Image;from concurrent.futures import ThreadPoolExecutor as Ex;import urllib.request,math;from pyproj import Transformer;from scipy.ndimage import map_coordinates,gaussian_filter
t0=time.time();H='https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/32/U/';cx,cz=-138.,-342.;R=18000.;W=2048;b=(355107+cx-R,5580564-cz-R,355107+cx+R,5580564-cz+R)
def one(k):
    with rasterio.open(H+f'{k}/2023/9/S2A_32U{k}_20230906_1_L2A/TCI.tif') as d: return d.read(window=from_bounds(*b,d.transform),out_shape=(3,W,W),boundless=True,fill_value=0)
if not os.path.exists('roam/raw/s2.npy') or np.load('roam/raw/s2.npy',mmap_mode='r').shape!=(3,W,W) or '-f' in sys.argv:
    with Ex(2) as ex: a,c=ex.map(one,('LB','LA'))
    a=np.where(a.sum(0)>0,a,c);np.save('roam/raw/s2.npy',a)
a=np.load('roam/raw/s2.npy');print('empty',(a.sum(0)==0).mean(),round(time.time()-t0),'s');a=np.moveaxis(a,0,2).astype(np.float32)/255;lin=lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4);srgb=lambda c:np.where(c<=.0031308,c*12.92,1.055*np.clip(c,0,1)**(1/2.4)-.055)
# same colours as the map inside: each channel takes over the distribution found there
mp=lin(np.asarray(Image.open('/home/user/nordschleife/assets/tex/l_map.webp').convert('RGB')).astype(np.float32)/255);px=2*R/W;x0=int((X0-(cx-R))/px)+1;z0=int((Z0-(cz-R))/px)+1;w=int(NX*TS/px)-1;h=int(NZ*TS/px)-1;ref=cv2.resize(mp,(w,h),interpolation=cv2.INTER_AREA);src=lin(a)[z0:z0+h,x0:x0+w];q=np.linspace(0,1,64);o=np.dstack([np.interp(lin(a)[...,k],np.quantile(src[...,k],q)+np.arange(64)*1e-7,np.quantile(ref[...,k],q)) for k in range(3)]);print('match',ref.mean((0,1)).round(3),o[z0:z0+h,x0:x0+w].mean((0,1)).round(3))
Image.fromarray((srgb(np.clip(o,0,1))*255+.5).astype(np.uint8)).save('/home/user/nordschleife/assets/tex/l_ring.webp',quality=80,method=5)
# heights
T=Transformer.from_crs(25832,4326,always_xy=True);Z=12;f=lambda lo,la:((lo+180)/360*2**Z,(1-math.asinh(math.tan(math.radians(la)))/math.pi)/2*2**Z);c=[f(*T.transform(355107+x,5580564-z)) for x in(cx-R,cx+R) for z in(cz-R,cz+R)];tx0,tx1=int(min(p[0] for p in c)),int(max(p[0] for p in c));ty0,ty1=int(min(p[1] for p in c)),int(max(p[1] for p in c));M=np.zeros(((ty1-ty0+1)*256,(tx1-tx0+1)*256),np.float32)
def g(k): x,y=k;im=np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{Z}/{x}/{y}.png',timeout=60).read())).convert('RGB')).astype(np.float32);M[(y-ty0)*256:(y-ty0+1)*256,(x-tx0)*256:(x-tx0+1)*256]=im[...,0]*256+im[...,1]+im[...,2]/256-32768
with Ex(16) as ex: list(ex.map(g,[(x,y) for x in range(tx0,tx1+1) for y in range(ty0,ty1+1)]))
M=gaussian_filter(M,1.2)
def hh(x,z): lo,la=T.transform(355107+x,5580564-z);u=((lo+180)/360*2**Z-tx0)*256-.5;v=((1-np.arcsinh(np.tan(np.radians(la)))/np.pi)/2*2**Z-ty0)*256-.5;return map_coordinates(M,[v,u],order=1,mode='nearest')-329.79
st=256.;ix=np.arange(math.floor((cx-R-X0)/st),math.ceil((cx+R-X0)/st)+1);iz=np.arange(math.floor((cz-R-Z0)/st),math.ceil((cz+R-Z0)/st)+1);X,Zz=np.meshgrid(X0+ix*st,Z0+iz*st);Y=hh(X.ravel(),Zz.ravel()).reshape(X.shape);far=np.load('roam/farH.npy');gx,gz=X0+np.arange(NX*16+1)*32,Z0+np.arange(NZ*16+1)*32
on=(X>=X0)&(X<=X0+NX*TS)&(Zz>=Z0)&(Zz<=Z0+NZ*TS);jx=np.clip(((X-X0)/32).round().astype(int),0,NX*16);jz=np.clip(((Zz-Z0)/32).round().astype(int),0,NZ*16);Y=np.where(on,far[jz,jx]-.3,Y);N=nrm(np.dstack([-np.gradient(Y,st,axis=1),np.ones_like(Y),-np.gradient(Y,st,axis=0)]));n=X.shape;id_=np.arange(X.size).reshape(n);ins=(X[:-1,:-1]>=X0-1)&(X[:-1,:-1]<X0+NX*TS-1)&(Zz[:-1,:-1]>=Z0-1)&(Zz[:-1,:-1]<Z0+NZ*TS-1)
# cells of 4 km, each its own piece
V=[];I=[];K=[];vo=0
for a_ in range(0,n[0]-1,16):
    for b_ in range(0,n[1]-1,16):
        s=np.s_[a_:min(a_+17,n[0]),b_:min(b_+17,n[1])];m=~ins[a_:a_+16,b_:b_+16]
        if not m.any(): continue
        P=np.c_[X[s].ravel(),Y[s].ravel(),Zz[s].ravel()];sh=X[s].shape;i=np.arange(sh[0]*sh[1]).reshape(sh);t=np.concatenate([np.c_[i[:-1,:-1][m],i[1:,:-1][m],i[:-1,1:][m]],np.c_[i[:-1,1:][m],i[1:,:-1][m],i[1:,1:][m]]]);P=np.round(P*8)/8;uv=np.c_[(P[:,0]-(cx-R))/(2*R),(P[:,2]-(cz-R))/(2*R)];V.append(pack(P,np.round(N[s].reshape(-1,3)*42)/42,uv,np.zeros((len(P),2)),np.ones((len(P),4))));I.append(t+vo);vo+=len(P);r=(P.min(0)+P.max(0))/2;K.append([0,0,*np.round(r*10).astype(int).tolist(),int(np.linalg.norm(P-r,axis=1).max()*10)+2,len(t)])
np.concatenate(V).tofile('roam/ring.v');np.concatenate(I).astype(np.uint32).tofile('roam/ring.i');json.dump(K,open('roam/ring.k','w'));print(vo,'verts',sum(map(len,I)),'tris',os.path.getsize('/home/user/nordschleife/assets/tex/l_ring.webp')>>10,'KB picture',round(time.time()-t0),'s')
