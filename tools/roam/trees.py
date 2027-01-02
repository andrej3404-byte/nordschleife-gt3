import warnings;warnings.filterwarnings('ignore')
import numpy as np,pickle,shapely,sys,os,time;sys.path.insert(0,'roam');import surf;from geo import *;from scipy.spatial import cKDTree;from scipy.ndimage import distance_transform_edt as edt;import cv2
from shapely.geometry import LineString;t0=time.time();Z,E,res=surf.Z,surf.E,surf.res;TH=pickle.load(open('roam/things.pkl','rb'));BL=pickle.load(open('roam/bld.pkl','rb'));rng=np.random.default_rng(11)
# what lies where, as pictures of one metre
W,H=NX*512,NZ*512
def ras(g,lw=0):
    M=np.zeros((H,W),np.uint8)
    for q in shapely.get_parts(shapely.get_parts(g)):
        if q.geom_type!='Polygon' or q.is_empty: continue
        f=lambda r:np.ascontiguousarray(((shapely.get_coordinates(r)-[X0,Z0])*16-8).round().astype(np.int32)).reshape(-1,1,2);cv2.fillPoly(M,[f(q.exterior)]+[f(r) for r in q.interiors],1,cv2.LINE_8,4)
    return M
L={k:ras(Z[k]) for k in('asph','pave','grav','walk','court','dw_pave','dw_asph','dw_grav','foot','track','forest','lawn','field','hole','yard','park','pitch','water','scrub','mown','build','play')}
at=lambda M,p:M[np.clip((p[:,1]-Z0).astype(int),0,H-1),np.clip((p[:,0]-X0).astype(int),0,W-1)]
road=L['asph']|L['pave']|L['grav'];dist=lambda M:edt(M==0).astype(np.float32);D1=dist(road);D2=dist(L['track']|L['walk']|L['court']|L['dw_pave']|L['dw_asph']|L['dw_grav']|L['foot']|L['play']|L['pitch']);D3=dist(L['build']);DF=dist(1-L['forest']);DT=np.minimum(D1,dist(L['track']));print('pictures',round(time.time()-t0),'s')
def free(p,r=2.4,b=3.0,t=1.2): return (at(D1,p)>r)&(at(D2,p)>t)&(at(D3,p)>b)&(at(L['yard'],p)==0)&(at(L['park'],p)==0)&(at(L['water'],p)==0)&(p[:,0]>X0+2)&(p[:,0]<X0+NX*TS-2)&(p[:,1]>Z0+2)&(p[:,1]<Z0+NZ*TS-2)
T=np.fromfile('roam/circ/trees.f32',np.float32).reshape(-1,8).astype(float);p=T[:,[0,2]];inh=at(L['hole'],p)>0;ok=inh|free(p,2.2,2.2,1.0);print('measured trees kept',ok.sum(),'of',len(T));T=T[ok];A=[np.c_[T[:,[0,2]],T[:,3:7]]];kt=cKDTree(T[:,[0,2]])
# woods: a jittered grid, denser where somebody drives past
st=6.;gx,gz=np.meshgrid(np.arange(X0+3,X0+NX*TS,st),np.arange(Z0+3,Z0+NZ*TS,st));g=np.c_[gx.ravel(),gz.ravel()];g=g+rng.uniform(-2.6,2.6,g.shape);g=g[(at(L['forest'],g)>0)&(at(L['hole'],g)==0)];near=at(D1,g);tk=at(DT,g);edge=at(DF,g);pr=np.where(near<28,.78,np.where(near<60,.34,.155));pr=np.maximum(pr,np.where(tk<11,.27,0));pr=np.maximum(pr,np.where(edge<9,.46,0));g=g[rng.random(len(g))<pr];g=g[free(g,2.6,4.5,1.7)];d,j=kt.query(g,k=8);ok=d[:,0]>4.6;g,d,j=g[ok],d[ok],j[ok]
big=(T[:,3].astype(int)&127)<6;jj=j[np.arange(len(g)),rng.integers(0,8,len(g))];s=T[jj];kb=s[:,3].astype(int)&127
# away from the survey the woods of the Eifel: spruce and beech in stands of their own
n1=cv2.resize(rng.normal(size=(H//180,W//180)).astype(np.float32),(W,H),interpolation=cv2.INTER_CUBIC);con=at(n1,g)>.05;u=rng.random(len(g));far=d[:,0]>120;kk=np.where(con,np.where(u<.66,0,np.where(u<.9,1,4)),np.where(u<.55,4,np.where(u<.86,5,3)));small=kb>5;k=np.where(far|small&(rng.random(len(g))<.5),kk,kb)
w=np.where(far|small,rng.uniform(.85,1.2,len(g)),s[:,4]);h=np.where(far|small,np.where(k==0,1.15,np.where(k==1,1.3,1.))*rng.uniform(.8,1.15,len(g)),s[:,5]);mant=at(DF,g)<5;y=rng.random(len(g))<np.where(mant,.5,.06);k=np.where(y,rng.choice([7,8,6],len(g),p=[.5,.35,.15]),k);w=np.where(y,rng.uniform(.7,1.3,len(g)),w);h=np.where(y,rng.uniform(.6,1.1,len(g)),h);A.append(np.c_[g,k+128*(rng.random(len(g))<.5),w,h,rng.uniform(.85,1.12,len(g))]);print('woods',len(g),round(time.time()-t0),'s')
def add(p,kinds,pk,w,h,**f):
    p=np.asarray(p);p=p[free(p,**f)&(at(L['hole'],p)==0)]
    if len(p): A.append(np.c_[p,rng.choice(kinds,len(p),p=pk)+128*(rng.random(len(p))<.5),rng.uniform(*w,len(p)),rng.uniform(*h,len(p)),rng.uniform(.86,1.14,len(p))])
    return len(p)
# gardens
m=(L['lawn']>0)&(D3<26)&(D3>3);zi,xi=np.nonzero(m[::2,::2]);c=np.c_[X0+xi*2.+1,Z0+zi*2.+1];n=len(c);q=lambda f:c[rng.random(n)<f]+rng.uniform(-1,1,(1,2));print('garden area ha',n*4/1e4)
print('garden trees',add(q(4/420.),[4,5,3,1,0],[.34,.34,.12,.08,.12],(.42,.72),(.34,.60),r=3.,b=4.2,t=1.6),'bushes',add(q(4/150.),[7,8,6],[.38,.44,.18],(.45,.85),(.35,.72),r=1.6,b=1.6,t=.9))
m=(L['lawn']>0)&(D3>=26);zi,xi=np.nonzero(m[::3,::3]);c=np.c_[X0+xi*3.+1,Z0+zi*3.+1];n=len(c);print('orchards',add(q(9/900.),[4,5,7,8],[.3,.25,.2,.25],(.5,.9),(.4,.8),r=3.5,b=5,t=2))
# single trees and rows that are on the map
pt=[x for x in TH['tree'] if x.geom_type=='Point'];print('mapped trees',add([(x.x,x.y) for x in pt],[4,5,3],[.45,.45,.1],(.6,1.),(.5,.9),r=1.2,b=2,t=.4));rw=[shapely.line_interpolate_point(x,d_) for x in TH['row'] if 'Line' in x.geom_type for d_ in np.arange(3,x.length,8.)];print('rows',add([(x.x,x.y) for x in rw],[5,4],[.6,.4],(.7,1.),(.6,.9),r=1.5,b=2,t=.6))
# hedgerows along the edges of fields and farm tracks, avenues beside country roads
hr=[]
for i,(kd,poly) in enumerate(TH['fields']):
    for r in shapely.get_parts(poly):
        ln=r.exterior
        for a in np.arange(0,ln.length,60.):
            if rng.random()<.17: hr+=[ln.interpolate(a+b) for b in np.arange(0,60,2.6)]
q_=np.array([(x.x,x.y) for x in hr]);q_=q_[at(DF,q_)==0]+rng.normal(0,.9,(np.sum(at(DF,q_)==0),2));b_=rng.random(len(q_))<.80;print('hedgerows',add(q_[b_],[7,8,6],[.52,.42,.06],(.7,1.35),(.55,1.1),r=3.,b=6,t=1.7),add(q_[~b_],[4,5,3],[.45,.4,.15],(.6,1.),(.5,.9),r=4,b=8,t=2.4))
av=[]
for e in E:
    if e.get('drop') or e['rk']<3 or e['town']>.3: continue
    l=LineString(e['xy']);sd=1 if rng.random()<.5 else -1
    for a in np.arange(0,l.length,112.):
        if rng.random()<.36:
            for b in np.arange(a,min(a+112,l.length),14.): x=l.interpolate(b);y=l.interpolate(min(b+1,l.length));d_=np.array([y.x-x.x,y.y-x.y]);d_/=np.linalg.norm(d_)+1e-9;o=e['w']/2+4.6;av.append((x.x-d_[1]*o*sd,x.y+d_[0]*o*sd))
print('avenues',add(av,[5,4],[.6,.4],(.8,1.05),(.7,1.),r=3.2,b=6,t=2));T=np.concatenate(A)
# thinning in the distance: only what stands inside a dense wood may be left out far away
k=T[:,2].astype(int)&127;tall=np.array([19.,14.1,20.5,20.5,22.1,17.2,6.6,3.,8.9])[k]*T[:,4];p=T[:,:2];kt=cKDTree(p);nb=kt.query(p,k=13,distance_upper_bound=18.);idx=nb[1][:,1:];v=np.isfinite(nb[0][:,1:]);idx=np.where(v,idx,0);tl=tall[idx]>.5*tall[:,None];v&=tl;cnt=v.sum(1);vec=(p[idx]-p[:,None])*v[...,None];side=np.where(cnt>0,np.linalg.norm(vec.sum(1),axis=1)/np.maximum(cnt,1)/18,1.);q=np.clip(np.minimum(1,cnt*.085)*np.minimum(1,1.15-side*1.1),0,1);q=np.clip((q-.5)*2.2,-1,1);open_=1-np.maximum(0,q);h=rng.random(len(p));hh=h*np.minimum(1,184/np.maximum(1,tall*73*open_));y=surf.height(p)[0] if len(p)<4e5 else np.concatenate([surf.height(x)[0] for x in np.array_split(p,40)])
si,d=surf.onlap(p);inh=at(L['hole'],p)>0;y=np.where(inh&(np.abs(d)<24),surf.circ(si,np.clip(d,-24,24)),y);print('trees',len(T),'seen from afar',(hh<.27).sum(),'percentiles of rank',np.percentile(hh,[10,50,90]).round(3),round(time.time()-t0),'s');np.savez('roam/trees.npz',p=p,y=y,k=T[:,2].astype(np.uint8),w=T[:,3],h=T[:,4],t=T[:,5],r=hh)

# --- files: the trees seen from afar in one sheet for the region, the rest in the 1 km blocks
import json
R=hh;K=(T[:,2].astype(int)&127)|((T[:,2].astype(int)>>7)<<4);FAR=.27;tx=((p[:,0]-X0)//TS).astype(int);tz=((p[:,1]-Z0)//TS).astype(int);VD=np.dtype([('x','<u2'),('z','<u2'),('y','<u2'),('r','<u2'),('k','u1'),('w','u1'),('h','u1'),('t','u1')])
def mk(i,ox,oz):
    v=np.zeros(len(i),VD);v['x']=np.clip(np.round((p[i,0]-ox)*20),0,65535);v['z']=np.clip(np.round((p[i,1]-oz)*20),0,65535);v['y']=np.clip(np.round((y[i]+100)*20),0,65535);v['r']=np.clip(np.round(R[i]*65535/4)*4,0,65535);v['k']=K[i];v['w']=np.clip(np.round(T[i,3]*60)*2,1,255);v['h']=np.clip(np.round(T[i,4]*60)*2,1,255);v['t']=np.clip(np.round(T[i,5]*30)*4,0,255);return v
def order(i): a=((p[i,0]-X0)/8).astype(int);b=((p[i,1]-Z0)/8).astype(int);return i[np.lexsort((np.where(b%2,-a,a),b))]
c=tx*NZ+tz;far=R<FAR;o=np.nonzero(far)[0];o=o[np.argsort(c[o],kind='stable')];cnt=np.bincount(c[o],minlength=NX*NZ);V=[];at_=0
for q in range(NX*NZ): i=order(o[at_:at_+cnt[q]]);at_+=cnt[q];V.append(mk(i,X0+(q//NZ)*TS,Z0+(q%NZ)*TS))
np.concatenate(V).tofile('roam/b/trees.bin');json.dump(cnt.tolist(),open('roam/b/trees.cnt','w'));b=(tx//2)*100+tz//2;nr=np.nonzero(~far)[0];nr=nr[np.argsort(b[nr],kind='stable')];u,s_,n_=np.unique(b[nr],return_index=True,return_counts=True)
for k_,a_,m_ in zip(u,s_,n_): i=order(nr[a_:a_+m_]);mk(i,X0+(k_//100)*1024,Z0+(k_%100)*1024).tofile('roam/b/%02d_%02d.tree'%(k_//100,k_%100))
print('far',len(o),'near',len(nr),round(time.time()-t0),'s')
