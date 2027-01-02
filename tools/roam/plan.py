# everything in plan: which kind of ground lies where
import warnings;warnings.filterwarnings('ignore')
import numpy as np,pickle,pyarrow.parquet as pq,shapely,sys,time,hashlib;sys.path.insert(0,'roam')
from shapely import wkb,STRtree;from shapely.geometry import LineString,Point,Polygon,box;from shapely.ops import unary_union,transform as tr,nearest_points;from pyproj import Transformer;from scipy.spatial import cKDTree;from geo import *
t0=time.time();I=Transformer.from_crs(4326,25832,always_xy=True);say=lambda *a:print(*a,round(time.time()-t0,1),'s',flush=True)
def loc(g): return tr(lambda x,y,z=None:(lambda e,n:(np.asarray(e)-355107,5580564-np.asarray(n)))(*I.transform(x,y)),g)
R=lambda n:pq.read_table(f'roam/raw/{n}.parquet').to_pylist();hs=lambda s:int(hashlib.md5(str(s).encode()).hexdigest()[:8],16)/4294967296
N_=pickle.load(open('roam/net.pkl','rb'));E=N_['E'];res=pickle.load(open('roam/built.pkl','rb'));B=pickle.load(open('roam/bld.pkl','rb'));ln=np.fromfile('roam/circ/line.f32',np.float32).reshape(-1,9).astype(float);N=len(ln);kt=cKDTree(ln[:,[0,2]]);BOX=box(X0,Z0,X0+NX*TS,Z0+NZ*TS);P=lambda g:shapely.make_valid(shapely.set_precision(g,.01))
def poly(g): # only the areas of a mixed result
    if g.is_empty: return Polygon()
    return unary_union([q for q in shapely.get_parts(g) if q.geom_type in('Polygon','MultiPolygon')]) if g.geom_type=='GeometryCollection' else g if 'Polygon' in g.geom_type else Polygon()
def onlap(p): _,i=kt.query(p);d=(p[:,1]-ln[i,2])*ln[i,3]-(p[:,0]-ln[i,0])*ln[i,4];return i,d
# --- bridges of road over road: the upper one is built separately
g_=[LineString(e['xy']) for e in E];T=STRtree(g_);OVER=[];drop=set()
for i,e in enumerate(E):
    for j in T.query(g_[i],predicate='crosses'):
        f=E[j]
        if j<=i or {e['a'],e['b']}&{f['a'],f['b']}: continue
        up,lo=(i,j) if e['br'] else (j,i)
        if E[up]['rk']<3: drop.add(up)
        else: x=g_[up].intersection(g_[lo]).centroid;OVER.append((up,lo,x.x,x.y))
E=[e for i,e in enumerate(E) if i not in drop] if not OVER else [dict(e,drop=i in drop) for i,e in enumerate(E)];print('bridges',OVER,'left out',len(drop))
# --- how much beside the track belongs to the circuit
dm=np.full((N,2),24.)
for k,e in enumerate(E):
    if e.get('drop') or e['under']: continue
    q=np.array(LineString(e['xy']).segmentize(1.5).coords);i,d=onlap(q);m=np.abs(d)<24+e['w']/2+1.7
    for a,b in zip(i[m],d[m]):
        sd=int(b>0);v=abs(b)-e['w']/2-1.7;r=np.arange(a-7,a+8)%N;dm[r,sd]=np.minimum(dm[r,sd],v)
dm=np.maximum(dm,np.c_[ln[:,5],ln[:,6]]+.9);br=[]
for e in E:
    if e['under']:
        s,x,z=e['under'];q=np.array(e['xy']);j=np.hypot(q[:,0]-x,q[:,1]-z).argmin();a=q[min(j+1,len(q)-1)]-q[max(j-1,0)];a/=np.linalg.norm(a);sn=max(.35,abs(a[0]*ln[s,4]-a[1]*ln[s,3]));L=int((e['w']/2+3.2)/sn);X_=int(26*np.sqrt(max(0,1-sn*sn))/sn)+1;r=np.arange(s-L-1-X_,s+L+2+X_)%N;dm[r]=np.minimum(dm[r],np.c_[ln[r,5],ln[r,6]]+.75) if X_>1 else np.c_[ln[r,5],ln[r,6]]+.75;r=np.arange(s-L-1,s+L+2)%N;dm[r]=np.c_[ln[r,5],ln[r,6]]+.75;br.append((int((s-L)%N),int((s+L)%N),round(float(sn),2)))
dm=np.minimum(dm,24.)
from scipy.ndimage import minimum_filter1d,gaussian_filter1d
sm=gaussian_filter1d(minimum_filter1d(dm,5,axis=0,mode='wrap'),1.2,axis=0,mode='wrap');keep=np.zeros(N,bool)
for a,b,_ in br: keep[np.arange(a,a+((b-a)%N)+1)%N]=True
dm=np.where(keep[:,None],dm,np.maximum(np.minimum(sm,dm),np.minimum(dm,np.c_[ln[:,5],ln[:,6]]+.9)))
L_=ln[:,[0,2]]+np.c_[ln[:,4],-ln[:,3]]*dm[:,:1];R_=ln[:,[0,2]]+np.c_[-ln[:,4],ln[:,3]]*dm[:,1:];j=np.r_[1:N,0];quad=shapely.convex_hull(shapely.polygons(np.stack([L_,L_[j],R_[j],R_,L_],1)));hole=P(shapely.union_all(quad[(shapely.area(quad)>.01)&~keep]).buffer(.02).buffer(-.02));hole=shapely.MultiPolygon([g for g in shapely.get_parts(hole) if g.area>150]);shapely.prepare(hole);_i=shapely.contains(hole,shapely.points(ln[:,0],ln[:,2]))|keep;assert _i.mean()>.995,('the circuit lies outside its own hole',_i.mean());print('circuit area ha',round(hole.area/1e4,1),'parts',len(hole.geoms),'bridges',br);say('hole')
# --- roads
nodes={}
for e in E:
    if e.get('drop'): continue
    for v,k in((e['a'],0),(e['b'],-1)): nodes.setdefault(v,[]).append((e['w'],e['xy'][k],e))
def kind(e): return 'pave' if e['sf']=='paving_stones' or e['c'] in('pedestrian','living_street') else 'grav' if e['sf'] in('gravel','unpaved','dirt') and e['rk']<2 else 'asph'
K={'asph':[],'pave':[],'grav':[]};deck=[]
upcut={}
for up,lo,x,z in OVER: upcut.setdefault(up,[]).append((Point(x,z).buffer((E[lo]['w']/2+4.6)*1.25),E[lo],x,z))
for k,e in enumerate(E):
    if e.get('drop'): continue
    g=LineString(e['xy'])
    for c,lo_,_,_ in upcut.get(k,[]):
        for q_ in shapely.get_parts(g.intersection(c)):
            if q_.length>3: deck.append(dict(e=k,line=q_,w=e['w'],lo=lo_['w']))
        g=g.difference(c)
    K[kind(e)].append(g.segmentize(7).buffer(e['w']/2,cap_style='flat',quad_segs=4))
for v,L in nodes.items():
    if len(L)>1:
        w=max(q[0] for q in L if True);best=max(L,key=lambda q:(q[2]['rk'],q[0]));K[kind(best[2])].append(Point(best[1]).buffer(sorted(q[0] for q in L)[-2]/2,quad_segs=4))
U={k:unary_union(v) for k,v in K.items()};A=U['asph'].buffer(3.6,quad_segs=5).buffer(-3.6,quad_segs=5).simplify(.03);A=P(A.segmentize(7.));U['pave']=P(poly(U['pave'].difference(A)).segmentize(7));U['grav']=P(poly(U['grav'].difference(A).difference(U['pave'])).segmentize(7));ALL=unary_union([A,U['pave'],U['grav']]);say('roads km2 %.3f'%(ALL.area/1e6))
# --- pavements
T2=STRtree([q['poly'] for q in B]);rb=res.buffer(4);shapely.prepare(rb);W=[]
for e in E:
    if e.get('drop') or e['rk']<2 or kind(e)!='asph': continue
    g=LineString(e['xy'])
    if not rb.intersects(g): continue
    g=g.intersection(rb);wd=1.85 if e['rk']>=3 else 1.55;h=hs(e['nm'] or e['id']);o=e['w']/2+.15+wd
    if e['rk']>=3 or h<.5: W.append(g.buffer(o,cap_style='flat',quad_segs=4))
    elif h<.85:
        for q in shapely.get_parts(g): W.append(q.buffer(o if h<.68 else -o,single_sided=True,cap_style='flat'))
BU=unary_union([q['poly'].buffer(.02) for q in B if (q.get('cls') or '') not in('roof','carport')]);AK=A.buffer(.15,quad_segs=3);walk=poly(unary_union(W).buffer(1.2).buffer(-1.2).difference(unary_union([AK,U['pave'],U['grav'],BU,hole.buffer(.4)])));walk=P(poly(walk.buffer(-.35).buffer(.35,join_style='mitre')));kerb=P(poly(AK.difference(ALL).intersection(walk.buffer(.18))));say('pavements m2 %d kerb m2 %d'%(walk.area,kerb.area))
# --- driveways and garden paths
TR=STRtree(g_);DW=[];rd=[e for e in E]
for n,b in enumerate(B):
    g=b['poly'];a=g.area
    if a<14 or not rb.contains(g.centroid): continue
    c=[j for j in TR.query(g,predicate='dwithin',distance=32) if not E[j].get('drop')]
    if not c: continue
    j=min(c,key=lambda j:g.distance(g_[j])-(3 if E[j]['rk']>1 else 0));h=hs((round(g.centroid.x),round(g.centroid.y)));u,v=nearest_points(g,g_[j]);L=LineString([u,v])
    if L.length<E[j]['w']/2+.6: continue
    if any(B[i]['poly'].intersection(L).length>.5 for i in T2.query(L) if i!=n): continue
    w=3.1 if (a<60 and a>14) or a>75 and h<.75 else 1.3;d=np.array(v.coords[0])-np.array(u.coords[0]);d/=np.linalg.norm(d)+1e-9;q=LineString([np.array(u.coords[0])-d*1.2,np.array(v.coords[0])]).buffer(w/2,cap_style='flat',join_style='mitre');DW.append((q,'asph' if h<.25 else 'pave' if h<.85 else 'grav'))
dw={k:P(poly(unary_union([q for q,z in DW if z==k]).difference(unary_union([AK,ALL,BU,hole.buffer(.4)])))) for k in('pave','grav','asph')};print('driveways',len(DW));say('driveways')
dwraw=P(unary_union([q for q,_ in DW]))
big_=unary_union([q['poly'] for q in B if q['poly'].area>40]);court=poly(big_.buffer(4.5,quad_segs=2).buffer(-4.5,quad_segs=2));front=poly(unary_union([walk,U['pave']]).buffer(3.2,quad_segs=2).intersection(big_.buffer(3.4,quad_segs=2)));court=P(poly(unary_union([court.intersection(ALL.buffer(40,quad_segs=2)),front]).buffer(-.4).buffer(.4).difference(unary_union([AK,ALL,BU,walk,hole.buffer(.4)]))));say('courts ha %.1f'%(court.area/1e4))
# --- yards, car parks, tracks, land cover
use=[(r['class'],loc(wkb.loads(r['geometry'])),r) for r in R('land_use')];lnd=[(r['class'],loc(wkb.loads(r['geometry'])),r) for r in R('land')];inf=[(r['class'],loc(wkb.loads(r['geometry'])),r) for r in R('infrastructure')];wat=[(r['class'],loc(wkb.loads(r['geometry'])),r) for r in R('water')]
pu=lambda L,c:P(unary_union([shapely.make_valid(g).buffer(0) for k,g,_ in L if k in c and 'Polygon' in g.geom_type]).intersection(BOX))
park=pu(inf,('parking','parking_space'));S=[(r['class'],loc(wkb.loads(r['geometry'])),r) for r in R('segment') if r['class'] in('track','path','footway','steps') and r['subtype']=='road'];trk=unary_union([g.segmentize(12).buffer(1.35,cap_style='flat',quad_segs=2) for k,g,_ in S if k=='track' and BOX.contains(g)]);foot=unary_union([g.buffer(.75,cap_style='flat',quad_segs=2) for k,g,_ in S if k in('footway','steps') and rb.intersects(g)])
Z=dict(hole=hole,asph=A,pave=U['pave'],grav=U['grav'],kerb=kerb,walk=walk,dw_pave=dw['pave'],dw_asph=dw['asph'],dw_grav=dw['grav'],foot=P(foot),court=court,dwraw=dwraw,park=park,yard=pu(use,('farmyard','commercial','industrial','retail','school','works','kindergarten')),track=P(trk.simplify(.05)),water=pu(wat,{k for k,_,_ in wat}),pitch=pu(use,('pitch',)),play=pu(use,('playground',)),forest=pu(lnd,('forest','wood')),scrub=pu(lnd,('scrub','heath')),field=pu(use,('farmland','plant_nursery','orchard')),lawn=P(res.intersection(BOX)),mown=pu(use,('grass','garden','cemetery','grave_yard','camp_site','religious')),build=P(BU))
say('land cover');print({k:round(v.area/1e4,1) for k,v in Z.items()});pickle.dump(dict(Z=Z,E=E,dm=dm,br=br,keep=keep,deck=deck,OVER=OVER,res=res),open('roam/plan.pkl','wb'));pickle.dump(dict(inf=inf,S=S,wat=[w for w in wat if 'Line' in w[1].geom_type],tree=[g for k,g,_ in lnd if k=='tree'],row=[g for k,g,_ in lnd if k=='tree_row'],fields=[(k,g) for k,g,_ in use if k in('farmland','meadow')]),open('roam/things.pkl','wb'));say('saved')
import json,base64
json.dump(dict(dm=base64.b64encode(np.round(dm*10).clip(0,255).astype(np.uint8).tobytes()).decode(),bridge=[[a,b] for a,b,_ in br],gate=[[*e['gate'],e['w']] for e in E if e.get('gate') and not e.get('drop')]),open('/home/user/nordschleife/assets/roam/seam.json','w'));print('gates',[e['gate'] for e in E if e.get('gate')])
