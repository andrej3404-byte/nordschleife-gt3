import warnings;warnings.filterwarnings('ignore')
import numpy as np,pickle,shapely,sys,time,os,triangle;sys.path.insert(0,'roam')
from shapely import STRtree;from shapely.geometry import LineString,Point,Polygon,box;from shapely.ops import unary_union;from scipy.spatial import cKDTree;from geo import *
L_=pickle.load(open('roam/plan.pkl','rb'));Z,E,dm,res=L_['Z'],L_['E'],L_['dm'],L_['res'];ln=np.fromfile('roam/circ/line.f32',np.float32).reshape(-1,9).astype(float);HC=np.fromfile('roam/circ/h.f32',np.float32).reshape(-1,99);N=len(ln);kt=cKDTree(ln[:,[0,2]])
def onlap(p): _,i=kt.query(p);d=(p[:,1]-ln[i,2])*ln[i,3]-(p[:,0]-ln[i,0])*ln[i,4];return i,d
def circ(i,d): c=np.clip(d/.48979+49,0,97.999);k=c.astype(int);f=c-k;return HC[i,k]*(1-f)+HC[i,k+1]*f
# all pieces of road as short straight segments
NB=np.zeros(N,bool)
for a_,b_,_ in L_['br']: NB[np.arange(a_-4,a_+((b_-a_)%N)+5)%N]=True
decks={}
for q in L_['deck']: decks.setdefault(q['e'],[]).append(q)
SA,SB=[],[]
for n,e in enumerate(E):
    if e.get('drop'): continue
    town=e['town'];side=1.9 if e['rk']>=2 and town>.5 else .35
    for a in range(len(e['xy'])-1):
        m=(e['xy'][a]+e['xy'][a+1])/2
        if n in decks and any(q['line'].distance(Point(m))<.5 for q in decks[n]): continue
        SA.append((*e['xy'][a],*e['xy'][a+1]));SB.append((e['h'][a],e['h'][a+1],e['w'],e['rk'],side,n,town))
SA=np.array(SA);SB=np.array(SB);SL=shapely.linestrings(SA.reshape(-1,2,2));ST=STRtree(SL)
hb=Z["hole"]
def height(p,label=None,kerb=None):
    n=len(p);g=G(p[:,0],p[:,1]);P=shapely.points(p);i,j=ST.query(P,predicate='dwithin',distance=17.);o=g.copy();ex=np.full(n,99.);near=np.full(n,-1);lat=np.zeros(n);par=np.zeros(n)
    if len(i):
        a=SA[j];b=SB[j];d=a[:,2:]-a[:,:2];l2=(d**2).sum(1)+1e-9;t=np.clip(((p[i]-a[:,:2])*d).sum(1)/l2,0,1);q=a[:,:2]+d*t[:,None];v=p[i]-q;D=np.hypot(v[:,0],v[:,1]);h=b[:,0]+(b[:,1]-b[:,0])*t;x=np.maximum(0,D-b[:,2]/2);w=1/(.22+x+.35*np.minimum(D,b[:,2]/2)/(b[:,2]/2))**4;sg=np.sign(d[:,0]*v[:,1]-d[:,1]*v[:,0])
        hs=np.bincount(i,w*h,n);ws=np.bincount(i,w,n);m=ws>0;hr=np.where(m,hs/np.maximum(ws,1e-12),0);np.minimum.at(ex,i,x);od=np.lexsort((D-b[:,2]/2,i));fi=od[np.r_[True,np.diff(i[od])>0]];near[i[fi]]=j[fi];lat[i[fi]]=(sg*D)[fi];e0=np.zeros(n);rk=np.zeros(n);tw=np.zeros(n);wd=np.ones(n);e0[i[fi]]=b[fi,4];rk[i[fi]]=b[fi,3];tw[i[fi]]=b[fi,6];wd[i[fi]]=b[fi,2]
        hr=np.where(m,hr-.022*np.minimum(np.abs(lat),wd/2)*(rk>=2)*(ex<=0)-.011*wd*(rk>=2)*(ex>0),hr);B=np.clip(np.abs(g-hr)*1.7+1.4,1.4,14.);f=np.clip((ex-e0)/B,0,1);f=f*f*(3-2*f);ditch=np.where((rk>=3)&(tw<.4),.22*np.exp(-((ex-2.0)/.7)**2),0);o=np.where(m&(ex<16.5),hr+(g-hr)*f-ditch,g)
    # the seam to the circuit
    si,d=onlap(p);dd=np.maximum(0,np.abs(d)-np.where(d<0,dm[si,0],dm[si,1]));c=(dd<5)&~NB[si]
    if c.any():
        si,d=si[c],d[c];hc=circ(si,np.sign(d)*np.minimum(np.abs(d),np.where(d<0,dm[si,0],dm[si,1])));f=np.clip(1-dd[c]/np.where(ex[c]<3,1.4,5.),0,1);f=f*f*(3-2*f);o[c]=o[c]*(1-f)+hc*f
    return o,ex,near,lat
ORDER=['asph','pave','grav','kface','ktop','walk','foot','dw_pave','dw_asph','dw_grav','court','build','park','yard','water','track','pitch','play','forest','scrub','field','mown','lawn'];LAB={k:i for i,k in enumerate(ORDER)};LAB['meadow']=len(ORDER)
SP=pickle.load(open('roam/split.pkl','rb'));DP=shapely.get_parts(Z['dwraw']);DT=STRtree(DP)
polys=lambda g:[q for q in shapely.get_parts(shapely.get_parts(g)) if q.geom_type=='Polygon' and q.area>1e-3]
def tile(tx,tz,gs=.01):
    x0,z0=X0+tx*TS,Z0+tz*TS;b=box(x0,z0,x0+TS,z0+TS);hole=SP['hole'].get((tx,tz),Polygon())
    if hole.area>TS*TS*.999: return None
    g={k:SP[k].get((tx,tz),Polygon()) for k in ORDER};kf=g['kface'].difference(g['asph']) if not g['ktop'].is_empty else Polygon();g['kface']=kf.intersection(g['ktop']) if not kf.is_empty else kf
    lines=[b.boundary];lines+=[hole.boundary] if not hole.is_empty else []
    for k in ORDER:
        q=g[k]
        if not q.is_empty: lines.append(q.boundary if 'Polygon' in q.geom_type else unary_union([w.boundary for w in polys(q)]))
    wk=unary_union([g['walk'],g['ktop']]);di=DT.query(b,predicate='intersects')
    if len(di) and not wk.is_empty: lines.append(unary_union(shapely.boundary(DP[di])).intersection(wk))
    # helper rows along the roads, so that banks and ditches have a shape
    ro=unary_union([g['asph'],g['grav'],g['pave']]);near=None
    bx=b.buffer(20)
    bz=np.arange(0,TS+1,16.);rim=np.concatenate([np.c_[x0+bz,np.full(len(bz),z0)],np.c_[x0+bz,np.full(len(bz),z0+TS)],np.c_[np.full(len(bz),x0),z0+bz],np.c_[np.full(len(bz),x0+TS),z0+bz]])
    lines+=[LineString(rim[i:i+2]) for i in range(len(rim)-1) if (i+1)%len(bz)];U=shapely.union_all(np.array(lines,object),grid_size=gs)
    segs=[];vid={};V=[]
    def vi(c):
        k=(round(c[0]*100),round(c[1]*100))
        if k not in vid: vid[k]=len(V);V.append((k[0]/100,k[1]/100))
        return vid[k]
    for l in shapely.get_parts(U):
        c=shapely.get_coordinates(l);ids=[vi(q) for q in c];segs+=[(a,d) for a,d in zip(ids,ids[1:]) if a!=d]
    V0=np.array(V);rng=np.random.default_rng(tx*1000+tz);ok=np.ones(1)
    kd=cKDTree(V0)
    def extra(pts,r):
        pts=pts[(pts[:,0]>x0+.5)&(pts[:,0]<x0+TS-.5)&(pts[:,1]>z0+.5)&(pts[:,1]<z0+TS-.5)];d,_=kd.query(pts);return pts[d>r]
    gr=np.stack(np.meshgrid(np.arange(x0+12,x0+TS,24.),np.arange(z0+12,z0+TS,24.)),-1).reshape(-1,2);X=[extra(gr+rng.uniform(-5,5,gr.shape),3.)]
    if not ro.is_empty:
        rs=ro.simplify(.2)
        for o,st,r in((1.2,8.,.5),(2.1,9.,.7),(4.2,11.,1.5),(8.5,15.,3.)):
            bl=rs.buffer(o,quad_segs=2).boundary;m=max(1,int(bl.length/st));X.append(extra(shapely.get_coordinates(shapely.line_interpolate_point(bl,np.linspace(0,1,m+1)[:-1],normalized=True)),r))
    X=np.concatenate(X)
    if len(X): # drop helpers that sit on top of each other
        k=cKDTree(X);keep=np.ones(len(X),bool)
        for i,j in k.query_pairs(1.1): 
            if keep[i]: keep[j]=False
        X=X[keep]
    segs=np.unique(np.sort(np.array(segs),axis=1),axis=0)
    for it in range(3):
        A=np.vstack([V0,X]);t=triangle.triangulate(dict(vertices=A-[x0,z0],segments=segs),'p');q=t['vertices']+[x0,z0];tr=t['triangles'];h,ex,ne,la=height(q)
        if it==2: break
        M=np.full((129,129),np.nan,np.float32);raster(q,tr,h,M,x0,z0,4.);yy,xx=np.mgrid[2:127:2,2:127:2] if it else np.mgrid[1:128:3,1:128:3];s=np.c_[x0+xx.ravel()*4.,z0+yy.ravel()*4.];s=s[shapely.distance(shapely.points(s),ro)>.6] if not ro.is_empty else s;hh,e2,_,_=height(s);er=np.abs(hh-M[((s[:,1]-z0)/4).astype(int),((s[:,0]-x0)/4).astype(int)]);lim=np.where(e2<16,.22,.55);bad=er>lim;s=s[bad];er=er[bad]
        if not len(s): break
        od=np.argsort(-er);s=s[od];k=cKDTree(s);kp=np.ones(len(s),bool)
        for i,js in enumerate(k.query_ball_point(s,13.)):
            if kp[i]:
                for j in js:
                    if j>i: kp[j]=False
        kd=cKDTree(q);X=np.vstack([X,extra(s[kp],1.5)])
    c=q[tr].mean(1);pc=shapely.points(c);lab=np.full(len(tr),LAB['meadow']);free=np.ones(len(tr),bool)
    if not hole.is_empty: inh=shapely.contains_properly(hole,pc);lab[inh]=-1;free&=~inh
    for k in ORDER:
        if g[k].is_empty: continue
        for w in polys(g[k]):
            f=np.nonzero(free)[0]
            if not len(f): break
            bb=w.bounds;m=f[(c[f,0]>=bb[0])&(c[f,0]<=bb[2])&(c[f,1]>=bb[1])&(c[f,1]<=bb[3])]
            if len(m): shapely.prepare(w);m=m[shapely.contains(w,pc[m])];lab[m]=LAB[k];free[m]=False
    ar=q[tr];ar=(ar[:,1,0]-ar[:,0,0])*(ar[:,2,1]-ar[:,0,1])-(ar[:,1,1]-ar[:,0,1])*(ar[:,2,0]-ar[:,0,0]);tr=np.where((ar>0)[:,None],tr[:,[0,2,1]],tr);ok=(np.abs(ar)>2e-4)&(lab>=0)&(lab!=LAB['build']);tr=tr[ok];lab=lab[ok]
    # kerb stones and pavements stand 11 cm above the road, 2 cm where cars cross them
    hi=np.zeros(len(q),bool);lo=np.zeros(len(q),bool);R=np.isin(lab,[LAB[k] for k in('ktop','walk')]);hi[tr[R]]=True;R=np.isin(lab,[LAB[k] for k in('asph','pave','grav')]);lo[tr[R]]=True;up=hi&~lo;u=np.nonzero(up)[0]
    if len(u):
        st=np.full(len(u),.11)
        if len(di): dd=shapely.distance(shapely.points(q[u]),unary_union(DP[di]));st=np.where(dd<.05,.022,np.minimum(.11,.022+dd*.2))
        h[u]+=st
    rest=(~up)&(~lo)&(ex<2.6);adj=np.isin(lab,[LAB[k] for k in('court','dw_pave','dw_asph','dw_grav','foot','lawn','mown')]);z=np.zeros(len(q),bool);z[tr[adj]]=True;wkd=rest&z
    if wkd.any() and not g['walk'].is_empty: m=np.nonzero(wkd)[0];dd=shapely.distance(shapely.points(q[m]),g['walk']);h[m]+=.10*np.clip(1-dd/2.,0,1)
    jn=np.zeros(len(q));return dict(q=q,h=h,tr=tr,lab=lab,ex=ex,ne=ne,la=la,hole=not hole.is_empty)
if __name__=='__main__':
    t0=time.time()
    for a in sys.argv[1:]:
        tx,tz=map(int,a.split(','));r=tile(tx,tz);print(a,'verts',len(r['q']),'tris',len(r['tr']),{ORDER[k] if k<len(ORDER) else 'meadow':int((r['lab']==k).sum()) for k in np.unique(r['lab'])},round(time.time()-t0,1),'s')
