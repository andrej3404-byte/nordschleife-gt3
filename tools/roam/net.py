# the road network with real courses, widths, heights and town/country flags
import warnings;warnings.filterwarnings('ignore')
import numpy as np,json,pickle,pyarrow.parquet as pq,time
import shapely;from shapely import wkb,STRtree;from shapely.geometry import LineString,Point,Polygon,MultiPolygon;from shapely.ops import unary_union,transform as tr
from pyproj import Transformer;from scipy.interpolate import LinearNDInterpolator,NearestNDInterpolator;from scipy.sparse import coo_matrix,diags,identity;from scipy.sparse.linalg import spsolve;from scipy.spatial import Delaunay
import sys;sys.path.insert(0,'roam');from dem import sample
t0=time.time();I=Transformer.from_crs(4326,25832,always_xy=True)
def loc(g): return tr(lambda x,y,z=None:(lambda e,n:(np.asarray(e)-355107,5580564-np.asarray(n)))(*I.transform(x,y)),g)
R=lambda n:pq.read_table(f'roam/raw/{n}.parquet').to_pylist()
from geo import *
ground=G
ln=np.fromfile('roam/circ/line.f32',np.float32).reshape(-1,9).astype(float);N=len(ln);kt=__import__('scipy.spatial',fromlist=['cKDTree']).cKDTree(ln[:,[0,2]])
def onlap(p): # lap position and signed distance, + to the right
    _,i=kt.query(p);d=(p[:,1]-ln[i,2])*ln[i,3]-(p[:,0]-ln[i,0])*ln[i,4];return i,d
# --- segments
S=R('segment');keep={'primary':7.2,'secondary':6.6,'tertiary':6.0,'unclassified':5.0,'residential':5.4,'living_street':5.0,'service':3.6,'pedestrian':4.5,'unknown':3.6};rank=dict(primary=5,secondary=4,tertiary=3,unclassified=2,residential=2,living_street=2,pedestrian=1,service=1,unknown=0)
use=[loc(wkb.loads(r['geometry'])) for r in R('land_use') if r['class'] in('residential','commercial','retail','industrial','school','farmyard','religious')];res=unary_union([g.buffer(12) for g in use if g.geom_type!='Point']);print('built-up %.2f km2'%(res.area/1e6))
E=[];V={};vx=[];REG=shapely.box(X0+3,Z0+3,X0+NX*TS-3,Z0+NZ*TS-3);shapely.prepare(REG)
def node(k,pt):
    if k not in V: V[k]=len(vx);vx.append(pt)
    return V[k]
shapely.prepare(res)
for r in S:
    if r['subtype']!='road' or r['class'] not in keep: continue
    g=loc(wkb.loads(r['geometry']));L=g.length
    if not REG.contains(g): continue
    if L<1.5: continue
    fl={f for q in (r['road_flags'] or []) for f in q['values']}
    if 'is_abandoned' in fl or 'is_tunnel' in fl or 'is_covered' in fl: continue
    sub=r['subclass'];w=keep[r['class']];wr=[q['value'] for q in (r['width_rules'] or []) if q['value']]
    if wr and 2.5<wr[0]<14: w=max(3.,min(wr[0],9.))
    if sub=='driveway': w=3.
    elif sub=='parking_aisle': w=5.
    sf=(r['road_surface'] or [{}])[0].get('value');sp=[q['max_speed']['value'] for q in (r['speed_limits'] or []) if q['max_speed']];nm=r['names'] and r['names']['primary'];rt=[q['ref'] for q in (r['routes'] or []) if q.get('ref')]
    cs=sorted({(round(min(max(c['at'],0),1)*L,2),c['connector_id']) for c in r['connectors']});cs=[c for i,c in enumerate(cs) if not i or c[0]-cs[i-1][0]>.05]
    ow=any(a.get('access_type')=='denied' and (a.get('when') or {}).get('heading')=='backward' for a in (r['access_restrictions'] or []))
    for (a,ca),(b,cb) in zip(cs,cs[1:]):
        if b-a<.3: continue
        q=shapely.ops.substring(g,a,b);na,nb=node(ca,q.coords[0]),node(cb,q.coords[-1]);E.append(dict(a=na,b=nb,g=q,w=w,c=r['class'],sub=sub,rk=rank[r['class']],sf=sf,sp=min(sp) if sp else None,nm=nm,rt=rt[0] if rt else None,br='is_bridge' in fl,ow=ow,id=r['id']))
print(len(E),'edges',len(vx),'nodes %.0f km'%(sum(e['g'].length for e in E)/1000))
vx=np.array(vx);deg=np.bincount(np.array([[e['a'],e['b']] for e in E]).ravel(),minlength=len(vx))
TL=LineString(ln[:,[0,2]]);UNDER=[];gone=0;Ek=[];GT=[]
PASS=[(1405,783),(-886,2366),(-1058,2238),(-2394,1783),(-864,-1986)]
for e in E:
    x=e['g'].intersection(TL);e['under']=None
    if x.is_empty: 
        q=np.array(e['g'].segmentize(4).coords);i,d=onlap(q);wl=np.where(d<0,ln[i,5],ln[i,6]);ins=(np.abs(d)<wl+1.2)
        if ins.mean()>.35 and e['rk']<3: gone+=1;continue # service lanes inside the rails: the circuit has its own ground there
        Ek.append(e);continue
    x=x if x.geom_type=='Point' else x.centroid;near=[p for p in PASS if (p[0]-x.x)**2+(p[1]-x.y)**2<45**2]
    if near and e['rk']>=3: i,_=onlap(np.array([[x.x,x.y]]));e['under']=(int(i[0]),x.x,x.y);UNDER.append(e);Ek.append(e)
    else:
        gone+=1;i,_=onlap(np.array([[x.x,x.y]]));gt=[s for s in(19395,2285,4910,3235) if abs(int(i[0])-s)<60]
        if gt: # a way onto the circuit: the road runs up to the rail on both sides, the opening is made in the game
            L0=e['g'].length;ts=np.arange(0,L0+.01,.5);q=np.array([e['g'].interpolate(t).coords[0] for t in ts]);i,d=onlap(q);ins=np.abs(d)<np.where(d<0,ln[i,5],ln[i,6])+1.0;k=np.nonzero(ins)[0]
            for a,b,nd in((0.,ts[k[0]],e['a']),(ts[k[-1]],L0,e['b'])):
                if b-a<6: continue
                g=shapely.ops.substring(e['g'],a,b);vx=np.vstack([vx,[g.coords[-1] if a==0 else g.coords[0]]]) if isinstance(vx,np.ndarray) else vx;m=len(vx)-1;j=k[0] if a==0 else k[-1];Ek.append(dict(e,g=g,a=nd if a==0 else m,b=m if a==0 else nd,gate=(int(i[j]),int(d[j]>0)),w=max(e['w'],4.6),under=None,id=e['id']+str(m)));GT.append((int(i[j]),int(d[j]>0)))
E=Ek;print('ways onto the circuit',GT);print('left out on the circuit',gone,'underpasses',[(e['nm'] or e['rt'],e['under'][0],round(e['g'].length)) for e in UNDER])
used=sorted({v for e in E for v in(e['a'],e['b'])});mp={v:i for i,v in enumerate(used)};vx=vx[used];deg=np.zeros(len(vx),int)
for e in E: e['a']=mp[e['a']];e['b']=mp[e['b']];deg[e['a']]+=1;deg[e['b']]+=1
# --- resample every edge, then one least squares for all heights: close to the ground, smooth along the road, equal at junctions
n=len(vx);P=[vx];own=[]
for e in E:
    m=max(1,int(np.ceil(e['g'].length/7.)));q=np.array([e['g'].interpolate(k/m,True).coords[0] for k in range(m+1)]);ix=[e['a']]+list(range(n,n+m-1))+[e['b']];n+=m-1;P.append(q[1:-1].reshape(-1,2));e['ix']=np.array(ix);e['st']=np.linspace(0,e['g'].length,m+1)
P=np.concatenate(P);h=ground(P[:,0],P[:,1]);h=np.where(np.isnan(h),np.nanmedian(h),h);print(len(P),'points on the roads')
ri,ci,va,rhs=[],[],[],[];k=0
for e in E:
    ix,st=e['ix'],e['st'];sm={5:26.,4:22.,3:17.,2:11.,1:7.,0:6.}[e['rk']]
    for j in range(1,len(ix)-1): d=st[1];c=(sm/d)**2;ri+=[k]*3;ci+=[ix[j-1],ix[j],ix[j+1]];va+=[c,-2*c,c];k+=1
# the main road runs on through a junction without a dip
adj={}
for e in E:
    if len(e['ix'])>1: adj.setdefault(e['a'],[]).append((e['ix'][1],e,0));adj.setdefault(e['b'],[]).append((e['ix'][-2],e,1))
for v,L in adj.items():
    if len(L)<2: continue
    L=sorted(L,key=lambda q:-q[1]['rk']);best=None
    for i in range(len(L)):
        for j in range(i+1,len(L)):
            a=P[L[i][0]]-P[v];b=P[L[j][0]]-P[v];c=-(a@b)/(np.linalg.norm(a)*np.linalg.norm(b)+1e-9)+.3*(L[i][1]['rk']+L[j][1]['rk'])
            if best is None or c>best[0]: best=(c,i,j)
    _,i,j=best;sm={5:26.,4:22.,3:17.,2:11.,1:7.,0:6.}[min(L[i][1]['rk'],L[j][1]['rk'])];c=(sm/7)**2;ri+=[k]*3;ci+=[L[i][0],v,L[j][0]];va+=[c,-2*c,c];k+=1
A=coo_matrix((va,(ri,ci)),shape=(k,n)).tocsr();W=np.ones(n)
for e in E:
    if e['br']: W[e['ix'][1:-1]]=.002
li,ld=onlap(P);lim=ln[li,1]-5.3
for e in UNDER:
    for v in range(-1,1): pass
ud=np.zeros(n,bool);cap=np.full(n,1e9)
for e in UNDER:
    f=np.hypot(P[:,0]-e['under'][1],P[:,1]-e['under'][2])<46;on=np.zeros(n,bool)
    for q in E:
        if q['rk']>=3: on[q['ix']]=True
    f&=on;W[f]=.0005;ud|=f;g_=f&(np.abs(ld)<9);cap[g_]=lim[g_]
Wc=np.zeros(n);H=None
g_=[LineString(P[e['ix']]) for e in E];tq=STRtree(g_);LIFT=[]
for i_,e in enumerate(E):
    for j_ in tq.query(g_[i_],predicate='crosses'):
        f=E[j_]
        if j_>i_ and not {e['a'],e['b']}&{f['a'],f['b']} and max(e['rk'],f['rk'])>=3 and (e['br'] or f['br']): up,lo=(e,f) if e['br'] else (f,e); x=g_[i_].intersection(g_[j_]).centroid;(up['rk']>=3) and LIFT.append((up,lo,x.x,x.y))
print('lifted over another road',len(LIFT))
for it in range(12):
    H=spsolve((A.T@A+diags(W+Wc)).tocsc(),W*h+Wc*np.where(cap<1e8,cap,h));bad=(H>cap+.02)&(Wc==0)
    for up,lo,x,z in LIFT: # the upper road rises until a lorry fits underneath
        iu=np.array(up['ix']);il=np.array(lo['ix']);hl=H[il[np.hypot(*(P[il]-[x,z]).T).argmin()]];nr=iu[np.hypot(*(P[iu]-[x,z]).T)<16]
        if (H[nr]<hl+5.5).any(): h[nr]=hl+6.0;Wc[nr]=20.;cap[nr]=1e9;bad[nr]=False;h_up=True
    if it>6 and not bad.any(): break
    Wc[bad]=30.
for e in UNDER: j=np.hypot(P[e['ix'],0]-e['under'][1],P[e['ix'],1]-e['under'][2]).argmin();gr=np.abs(np.diff(H[e['ix']]))/max(e['st'][1],.5)*100;print('  under the track:',e['nm'],'room %.1f m'%(ln[e['under'][0],1]-H[e['ix'][j]]),'steepest %.0f%%'%gr.max());print('moved against the ground: percentiles',np.percentile(H-h,[1,10,50,90,99]).round(2),'time',round(time.time()-t0))
g=[np.abs(np.diff(H[e['ix']]))/max(e['st'][1],.5) for e in E if e['rk']>1];print('steepest stretches %',np.percentile(np.concatenate(g)*100,[50,90,99,100]).round(1))
# roads over roads without a junction
tr_=STRtree([e['g'] for e in E]);X=[]
for i,e in enumerate(E):
    for j in tr_.query(e['g'],predicate='crosses'):
        f=E[j]
        if j>i and not {e['a'],e['b']}&{f['a'],f['b']}: 
            x=e['g'].intersection(f['g']);x=x if x.geom_type=='Point' else x.centroid;X.append((e['c'],f['c'],e['br'],f['br'],round(x.x),round(x.y)))
print('road over road',len(X),X[:30])
for e in E: e['town']=float(np.mean([res.contains(Point(P[i])) for i in e['ix']]));e['xy']=P[e['ix']];e['h']=H[e['ix']]
pickle.dump(dict(E=E,P=P,H=H,nv=len(vx),deg=deg,under=[e['under'] for e in UNDER]),open('roam/net.pkl','wb'));shapely.to_wkb(res);pickle.dump(res,open('roam/built.pkl','wb'));print('town roads %.0f km'%(sum(e['g'].length*e['town'] for e in E if e['rk']>1)/1000))
