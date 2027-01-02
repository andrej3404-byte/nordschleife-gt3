import numpy as np,json
from collections import defaultdict
z=np.load('bldg/comp.npz');lt,src=z['lt'],z['src'];P=np.fromfile('bldg/p.raw',np.float32).reshape(-1,3).astype(float);C=np.fromfile('bldg/c.raw',np.uint8).reshape(-1,4);I=np.fromfile('bldg/i.raw',np.uint32).reshape(-1,3);roof=z['roof']
import pickle
_B=pickle.load(open('roam/bld.pkl','rb'));_K=pickle.load(open('roam/house.pkl','rb'))['keep'];_ids={_B[n]['b'] for n in _K};rng=np.random.default_rng(5);p=P[I];fn=np.cross(p[:,1]-p[:,0],p[:,2]-p[:,0]);ar=np.linalg.norm(fn,axis=1);ok=ar>1e-5;fn[ok]/=ar[ok,None];lo=p.min(1);hi=p.max(1);n=lt.max()+1
L=np.full((n,3),1e9);H=np.full((n,3),-1e9);np.minimum.at(L,lt,lo);np.maximum.at(H,lt,hi)
# small parts (dormers, chimneys, roof shells) belong to the building they stand on
S=H-L;big=[k for k in range(n) if S[k,1]>2.2 and max(S[k,0],S[k,2])>4.5];cell=defaultdict(list)
for k in big:
    for a in range(int(L[k,0]//40),int(H[k,0]//40)+1):
        for b in range(int(L[k,2]//40),int(H[k,2]//40)+1): cell[a,b].append(k)
par=np.arange(n);V=S.prod(1)
for k in range(n):
    if V[k]<=0 and S[k].max()<=0: continue
    c=(L[k]+H[k])/2;best=None
    for q in cell[int(c[0]//40),int(c[2]//40)]:
        if q!=k and V[q]>V[k]*3 and (c[[0,2]]>L[q][[0,2]]-.4).all() and (c[[0,2]]<H[q][[0,2]]+.4).all() and L[k,1]<H[q,1]+.6 and (best is None or V[q]>V[best]): best=q
    if best is not None and k not in set(): par[k]=best
for _ in range(4): par=par[par]
g=par[lt];BL=np.full((n,3),1e9);BH=np.full((n,3),-1e9);np.minimum.at(BL,g,lo);np.maximum.at(BH,g,hi)
wall=ok&(abs(fn[:,1])<.25)&~roof;print('walls',wall.sum(),'roof',roof.sum(),'other',(~wall&~roof).sum(),'buildings',len(np.unique(g)))
# eaves: height most of the wall area reaches
WA=np.zeros(n);np.add.at(WA,g[wall],ar[wall]/2)
eav=BH[:,1].copy();tops=defaultdict(list)
for t in np.where(wall)[0]: tops[g[t]].append((hi[t,1],ar[t]))
for k,v in tops.items():
    v=np.array(v);o=np.argsort(v[:,0]);cs=np.cumsum(v[o,1]);eav[k]=v[o][np.searchsorted(cs,cs[-1]*.45),0]
size=np.maximum(BH-BL,0);foot=size[:,0]*size[:,2];span=np.maximum(size[:,0],size[:,2]);hh=size[:,1]
uv=np.zeros((len(I),3,2));kind=np.full(len(I),-1);NT=[]  # new triangles: points, normal, uv, kind, tint, base
stat=defaultdict(int);STY={};TALL=[]
for n_ in _K:
    q_=_B[n_];c_=q_['poly'].centroid;cl=q_['cls'] or '';nm_=(q_.get('name') or '');hh_=q_['top']-q_['base'];a_=q_['poly'].area;core=np.hypot(c_.x+2262,c_.y+2640)
    STY[int(par[q_['b']])]='church' if cl in('church','chapel') else 'comm' if cl in('school','hospital','hotel','public','office') and a_>900 or 'Boulevard' in nm_ or 'Hotel' in nm_ or hh_>19 else 'hall' if cl in('industrial','supermarket','retail','sports_hall','warehouse') or a_>650 and core>420 else 'house' if core<420 or a_<480 else 'hall'
exec(open('roam/walls_s.py').read())
for t in np.where(~wall)[0]:
    f=fn[t]*(1 if fn[t,1]>=0 else -1);flat=f[1]>.985;h=np.array([f[2],0,-f[0]]);l=np.linalg.norm(h)
    if flat or l<1e-3: uv[t,:,0]=p[t][:,0]/4;uv[t,:,1]=p[t][:,2]/4;kind[t]=5
    else:
        h/=l;up=np.cross(f,h);up*=np.sign(up[1]) or 1;b=g[t];big_=foot[b]>420 or hh[b]>19;q_=4. if big_ else 2.6;uv[t,:,0]=p[t]@h/q_;uv[t,:,1]=-(p[t]@up)/q_;kind[t]=2 if big_ else 4
    stat[kind[t]]+=1
print(dict(stat));print('comm buildings',sum(1 for b in np.unique(g) if (foot[b]>900 and hh[b]>7.5) or hh[b]>19))
exec(open('bldg/more.py').read())

roots={par[b] for b in _ids}|_ids;keepT=np.where(ok&(kind>=0)&np.isin(g,list(roots)))[0];A=dict(p=p[keepT],n=fn[keepT],uv=uv[keepT],k=kind[keepT],c=C[I[keepT]],b=np.minimum(BL[g][keepT,1],1e9),g=g[keepT])
NT=[x for x in NT if len(x)<7 or True];cen={};rt=np.array(sorted(roots));
import shapely;from shapely import STRtree;ft=STRtree([_B[n]['poly'].buffer(.6) for n in _K]);
if NT:
    Np=np.array([x[0] for x in NT]);mid=Np.mean(1);hit=np.zeros(len(NT),bool);i_,_=ft.query(shapely.points(mid[:,[0,2]]),predicate='intersects');hit[i_]=True;NT=[x for x,h_ in zip(NT,hit) if h_]
if NT: A=dict(p=np.concatenate([A['p'],np.array([x[0] for x in NT])]),n=np.concatenate([A['n'],np.array([x[1] for x in NT])]),uv=np.concatenate([A['uv'],np.array([x[2] for x in NT])]),k=np.concatenate([A['k'],np.array([x[3] for x in NT])]),c=np.concatenate([A['c'],np.repeat(np.array([x[4] for x in NT])[:,None],3,1)]).astype(np.uint8),b=np.concatenate([A['b'],np.array([x[5] for x in NT])]))
import sys,os;sys.path.insert(0,'roam');from pk import pack,nrm;from geo import *
NM=json.load(open('roam/bnames.json'));os.makedirs('roam/x',exist_ok=True);mid=A['p'].mean(1);bx=((mid[:,0]-X0)//1024).astype(int);bz=((mid[:,2]-Z0)//1024).astype(int);tot=0
for f in os.listdir('roam/x'):
    if f.endswith('.pkl'): os.remove('roam/x/'+f)
for a in sorted(set(zip(bx.tolist(),bz.tolist()))):
    L=[]
    for k in range(7):
        t=np.nonzero((bx==a[0])&(bz==a[1])&(A['k']==k))[0]
        if not len(t): continue
        q=A['p'][t];nn=A['n'][t];geo_=np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0]);flip=(geo_*nn).sum(1)<0;o=np.where(flip[:,None],[[0,2,1]],[[0,1,2]]);r_=np.arange(len(t))[:,None];P_=q[r_,o].reshape(-1,3);U_=A['uv'][t][r_,o].reshape(-1,2);C_=A['c'][t][r_,o].reshape(-1,4)/255.;sd=np.c_[P_[:,1]-np.repeat(A['b'][t],3),np.zeros(len(P_))];L.append((NM[k],pack(P_,np.repeat(nrm(nn),3,0),U_,sd,C_),np.arange(len(P_),dtype=np.uint32).reshape(-1,3)));tot+=len(t)
    pickle.dump(L,open('roam/x/%02d_%02d.pkl'%a,'wb'))
# tall windows of churches, as openings of the same kind the houses have
print('church walls',len(TALL))
W={}
for pw,tx,nn,w,gy,yt in TALL:
    n=max(1,int(w//3.6));hh_=float(np.clip((yt-gy)*.48,2.2,5.2));wd=1.05;r=np.array([nn[2],0,-nn[0]])
    for i in range(n):
        c=pw*[1,0,1]+tx*(w*(i+.5)/n)+nn*.012;y=gy+(yt-gy)*.30;A=c-r*wd/2;B_=c+r*wd/2;q=np.array([[A[0],y,A[2]],[B_[0],y,B_[2]],[B_[0],y+hh_,B_[2]],[A[0],y+hh_,A[2]]]);k=2*(5+16*4);key=(int((c[0]-X0)//1024),int((c[2]-Z0)//1024));L=W.setdefault(key,[]);o=len(L)*4;L.append((q,np.repeat([nn],4,0),np.array([[k,1],[k+1,1],[k+1,0],[k,0]],float),np.tile([wd,hh_],(4,1))))
for key,L in W.items():
    f='roam/x/%02d_%02d.pkl'%key;old=pickle.load(open(f,'rb'));m=len(L);old.append(('w_open',pack(np.concatenate([l[0] for l in L]),np.concatenate([l[1] for l in L]),np.concatenate([l[2] for l in L]),np.concatenate([l[3] for l in L]),np.tile([.85,.84,.80,1.],(m*4,1))),(np.array([[0,1,2],[0,2,3]])[None]+np.arange(m)[:,None,None]*4).reshape(-1,3).astype(np.uint32)));pickle.dump(old,open(f,'wb'))
print('special buildings: triangles',tot,'blocks',len(os.listdir('roam/x')))
