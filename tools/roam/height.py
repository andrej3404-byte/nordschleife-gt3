import warnings;warnings.filterwarnings('ignore')
import numpy as np,sys,time;sys.path.insert(0,'roam');from geo import *;from dem import sample;from scipy.spatial import Delaunay,cKDTree;from scipy.ndimage import gaussian_filter
t0=time.time();p=np.load('roam/groundpts.npy');z=np.load('roam/raw/dem13.npz');D=(z['M'],*z['o'],0)
# the circuit's own ground, thinned to one point every 3 m, so that trees, banks and roads beside it fit exactly
C=[np.fromfile(f'roam/circ/{m}.f32',np.float32).reshape(-1,3) for m in('ground_bank','ground_forest','ground_grass')];C=np.concatenate(C).astype(float);k=np.round(C[:,[0,2]]/3).astype(np.int64);_,i=np.unique(k,axis=0,return_index=True);C=C[i];kt=cKDTree(C[:,[0,2]]);dd,_=kt.query(p[:,[0,2]],distance_upper_bound=4.);p=np.vstack([p[~np.isfinite(dd)],C]);print('points',len(p))
# a frame round the edge from the second model
gx=np.arange(GX0-20,GX0+GW*GR+41,40.);gz=np.arange(GZ0-20,GZ0+GH*GR+41,40.);ed=np.array([(x,z_) for x in gx for z_ in gz if x<-7125 or x>6860 or z_<-6262 or z_>5584]);p=np.vstack([p,np.c_[ed[:,0],sample(D,ed[:,0],ed[:,1]),ed[:,1]]])
t=Delaunay(p[:,[0,2]]).simplices;dn=sample(D,p[:,0],p[:,2]);P2=p[:,[0,2]];M=np.full((GH,GW),np.nan,np.float32);raster(P2,t,p[:,1],M,GX0,GZ0,GR);Q=np.full((GH,GW),np.nan,np.float32);raster(P2,t,dn,Q,GX0,GZ0,GR)
e=np.max([np.hypot(*(P2[t[:,a]]-P2[t[:,b]]).T) for a,b in((0,1),(1,2),(2,0))],0);w3=np.repeat(np.clip((e-50)/40,0,1)[:,None],3,1);W=np.zeros((GH,GW),np.float32);ix=np.arange(len(t)*3).reshape(-1,3);raster(P2[t].reshape(-1,2),ix,w3.ravel(),W,GX0,GZ0,GR);W=gaussian_filter(W,12)
yy,xx=np.mgrid[0:GH:4,0:GW:4];S=sample(D,GX0+xx.ravel()*GR,GZ0+yy.ravel()*GR).reshape(xx.shape).astype(np.float32);import cv2;S=cv2.resize(S,(GW,GH),interpolation=cv2.INTER_LINEAR);print('holes',np.isnan(M).sum());M=np.where(np.isnan(M),S,M);Q=np.where(np.isnan(Q),S,Q)
def tri_w(f): w=np.zeros((GH,GW),np.float32);raster(P2[t].reshape(-1,2),ix,np.repeat(f[:,None],3,1).ravel(),w,GX0,GZ0,GR);return w
Ss=gaussian_filter(S,14);far=gaussian_filter((tri_w((e>170).astype(float))>.5).astype(np.float32),18);far=np.clip(far*2,0,1);soft=np.clip(gaussian_filter(tri_w(np.clip((e-34)/30,0,1)),8)*1.3,0,1)
T1=gaussian_filter(M,7);M=M*(1-soft)+T1*soft;M+=W*(1-far)*np.clip(gaussian_filter(S-Q,10),-7,7)*.7;M=M*(1-far)+Ss*far
# tiny unevenness of a real meadow where the data is only coarse
rng=np.random.default_rng(3);nz=sum(a_*cv2.resize(rng.normal(size=(GH//k_+2,GW//k_+2)).astype(np.float32),(GW,GH),interpolation=cv2.INTER_CUBIC) for k_,a_ in((40,.5),(15,.16)));M+=np.maximum(soft,far)*nz
np.save('roam/G.npy',M.astype(np.float32))
g=M[::2,::2];sx=np.diff(g,axis=1)[:-1]/4;sz=np.diff(g,axis=0)[:,:-1]/4;sh=np.clip(.72+(-sx*.8-sz*.8)*1.1,0,1);sh=(sh*200+30*(g[:-1,:-1]-g.min())/(g.max()-g.min())).astype(np.uint8);cv2.imwrite('shots/relief.jpg',cv2.resize(sh,(1500,1280),interpolation=cv2.INTER_AREA));print('min max',M.min(),M.max(),round(time.time()-t0),'s')
