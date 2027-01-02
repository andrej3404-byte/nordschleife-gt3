# everything that stands along streets and gardens
import warnings;warnings.filterwarnings('ignore')
import numpy as np,pickle,shapely,sys,os,json,time,heapq;sys.path.insert(0,'roam');import surf;from geo import *;from shapely import STRtree;from shapely.geometry import LineString,Point,Polygon,box;from shapely.ops import unary_union;from collections import defaultdict,Counter;import pyarrow.parquet as pq;from shapely import wkb;from pyproj import Transformer
t0=time.time();E,Z,res=surf.E,surf.Z,surf.res;TH=pickle.load(open('roam/things.pkl','rb'));BL=pickle.load(open('roam/bld.pkl','rb'));BT=STRtree([b['poly'] for b in BL]);rng=np.random.default_rng(21);say=lambda *a:print(*a,round(time.time()-t0,1),'s',flush=True)
IT=Transformer.from_crs(4326,25832,always_xy=True);PL=[]
for r in pq.read_table('roam/raw/division.parquet').to_pylist():
    if r['subtype']=='locality' and r['class'] in('town','village','hamlet',None): g=wkb.loads(r['geometry']);e,n=IT.transform(g.x,g.y);PL.append((r['names']['primary'],e-355107,5580564-n,r['population'] or 0,r['class']))
H=lambda p:surf.height(np.atleast_2d(np.asarray(p,float)))[0]
h01=lambda k:((int(k)*2654435761)%2**32)/2**32
lines=[] # kind, points, seed : 0 hedge 1 wall 2 wood fence 3 mesh fence 4 guard rail 5 iron
things=[] # kind, x, z, heading, extra : drawn from scanned models or built: see props.js
adj=defaultdict(list)
for i,e in enumerate(E):
    if e.get('drop'): continue
    adj[e['a']].append((i,0));adj[e['b']].append((i,1))
def along(l,d): p=l.interpolate(d);a=l.interpolate(max(0,d-1));b=l.interpolate(min(l.length,d+1));t=np.array([b.x-a.x,b.y-a.y]);t/=np.linalg.norm(t)+1e-9;return np.array([p.x,p.y]),t
# --- what encloses the front gardens, house by house
hard=unary_union([Z['walk'],Z['asph'],Z['pave'],Z['kerb'],Z['foot'],Z['grav']]);gate=unary_union([Z['dwraw'].buffer(.35),Z['court'],Z['track'],Z['yard'],Z['park']]);edge=hard.buffer(.42,quad_segs=2).boundary;lawn=Z['lawn'].buffer(-.1);say('edges')
edge=shapely.intersection(shapely.get_parts(shapely.segmentize(edge,6.)),lawn);edge=shapely.get_parts(shapely.line_merge(shapely.union_all(edge)));gp=shapely.get_parts(gate);GT=STRtree(gp);out=[]
for l in edge:
    if l.length<2: continue
    i=GT.query(l,predicate='intersects')
    if len(i): l=l.difference(shapely.union_all(gp[i]))
    out+=[q for q in shapely.get_parts(l) if 'Line' in q.geom_type and q.length>1.6]
say('front edges',len(out),'km %.1f'%(sum(l.length for l in out)/1000));own=defaultdict(list);big=[n for n,b in enumerate(BL) if b['poly'].area>45];BT2=STRtree([BL[n]['poly'] for n in big])
for l in out:
    n=max(1,int(round(l.length/5)));c=shapely.get_coordinates(shapely.line_interpolate_point(l,(np.arange(n)+.5)/n,normalized=True));j=BT2.query_nearest(shapely.points(c),max_distance=15.)
    near=np.full(n,-1);near[j[0]]=j[1];a=0
    for k in range(1,n+1):
        if k==n or near[k]!=near[a]:
            if near[a]>=0: own[near[a]].append(shapely.ops.substring(l,a/n,k/n,normalized=True))
            a=k
cnt=Counter()
for b,L in own.items():
    u=h01(big[b]*7+3);k=0 if u<.27 else 1 if u<.44 else 2 if u<.60 else 3 if u<.68 else 5 if u<.74 else None
    if k is None: continue
    for l in L:
        if l.length<1.5: continue
        p=shapely.get_coordinates(l.simplify(.08).segmentize(4.));hh=H(p);lines.append((k,big[b]%997,p,hh));cnt[k]+=l.length
# hedges, walls, fences and guard rails that are on the map
for k,g,_ in TH['inf']:
    kk={'hedge':0,'wall':1,'retaining_wall':1,'fence':3,'guard_rail':4}.get(k)
    if kk is None: continue
    for l in shapely.get_parts(g.boundary if 'Polygon' in g.geom_type else g):
        if 'Line' not in l.geom_type or l.length<2: continue
        l=l.difference(unary_union([q.buffer(.2) for q in gp[GT.query(l,predicate='intersects')]])) if kk!=4 and len(GT.query(l,predicate='intersects')) else l
        for q in shapely.get_parts(l):
            if 'Line' in q.geom_type and q.length>2 and q.distance(Z['hole'])>.5: p=shapely.get_coordinates(q.segmentize(4.));lines.append((kk,int(q.length*13)%997,p,H(p)));cnt[kk]+=q.length
# guard rails where the ground falls away beside a main road
nr=0
for i,e in enumerate(E):
    if e.get('drop') or e['rk']<4 or e['town']>.3: continue
    l=LineString(e['xy'])
    if l.length<20: continue
    d=np.arange(6,l.length-6,8.)
    if not len(d): continue
    P=[along(l,x) for x in d];c=np.array([p for p,_ in P]);t=np.array([q for _,q in P]);n=np.c_[-t[:,1],t[:,0]]
    for s in(-1,1):
        o=c+n*s*(e['w']/2+1.15);drop_=H(c)-H(c+n*s*(e['w']/2+7.));bad=drop_>2.3;bad=np.convolve(bad,[1,1,1],'same')>0;a=None
        for k in range(len(d)+1):
            if k<len(d) and bad[k] and shapely.distance(Z['hole'],Point(o[k]))>2: a=k if a is None else a
            elif a is not None:
                if k-a>=4: p=o[a:k];lines.append((4,1,p,H(p)));nr+=(k-a)*8
                a=None
# nothing of all this may stand on a road or block a way that is driven on
_rb=[LineString(e['xy']).buffer(e['w']/2+.35,cap_style=2) for e in E if not e.get('drop') and e['rk']>=1];_rt=shapely.STRtree(_rb);new=[];cutm=0
for l in lines:
    g=LineString(np.asarray(l[1 if np.ndim(l[1])==2 else 2])[:,:2]);hit=_rt.query(g,predicate='intersects')
    if not len(hit): new.append(l);continue
    d=g.difference(shapely.union_all([_rb[i] for i in hit]));cutm+=g.length-d.length
    for p in getattr(d,'geoms',[d]):
        if p.length>1.5: k=list(l);j=1 if np.ndim(l[1])==2 else 2;k[j]=np.array(p.segmentize(4.).coords);k[j+1]=H(k[j]);new.append(tuple(k) if isinstance(l,tuple) else k)
print('kept off the roads: m',round(cutm));lines=new
print('line kinds m',{k:round(v) for k,v in cnt.items()},'guard rails m',nr);say('lines')
# --- lamps
ncore=lambda p:np.hypot(p[0]+2262,p[1]+2640)<330 or np.hypot(p[0]+850,p[1]-1990)<200
def clear(p,r=.9): return not len(BT.query(Point(p).buffer(r),predicate='intersects')) and shapely.distance(Z['hole'],Point(p))>1
for i,e in enumerate(E):
    if e.get('drop') or e['rk']<2 or e['town']<.5: continue
    l=LineString(e['xy']);step=33. if e['rk']>=3 else 38.;sd=1 if h01(i+9)<.5 else -1
    for d in np.arange(step*.4,l.length-3,step):
        p,t=along(l,d);n=np.array([-t[1],t[0]])*sd;q=p+n*(e['w']/2+.55)
        if clear(q,.5): things.append((1 if ncore(q) else 0,*q,np.arctan2(-n[0],-n[1]),0))
# --- delineator posts, one every 50 m on both sides, closer in bends
np_=0
for i,e in enumerate(E):
    if e.get('drop') or e['rk']<3 or e['town']>.4 or e['w']<5.4: continue
    l=LineString(e['xy'])
    for d in np.arange(12,l.length-8,50.):
        p,t=along(l,d);n=np.array([-t[1],t[0]])
        for s in(-1,1):
            q=p+n*s*(e['w']/2+.62)
            if clear(q,.3): things.append((2,*q,np.arctan2(t[0],t[1]),0 if s<0 else 1));np_+=1
# --- signs. Each: atlas cell, pole height
def sign(p,hd,cell,h=2.1): 
    if clear(p,.35): things.append((3,*p,hd,cell,h))
deg=Counter();top={}
for v,L in adj.items(): top[v]=max(E[j]['rk'] for j,_ in L);deg[v]=len([1 for j,_ in L if E[j]['rk']>=2])
def ends(j,k): l=LineString(E[j]['xy']);return l if k==0 else LineString(E[j]['xy'][::-1]) # runs away from the junction
for v,L in adj.items():
    if deg[v]<3 or top[v]<3: continue
    wide=max(E[j]['w'] for j,_ in L if E[j]['rk']==top[v])
    for j,k in L:
        e=E[j];l=ends(j,k)
        if l.length<14 or e['rk']<2: continue
        d=min(wide/2+5.,l.length-2);p,t=along(l,d);r=np.array([t[1],-t[0]])*-1 # seen by someone driving towards the junction: on their right
        q=p+np.array([t[1],-t[0]])*(e['w']/2+.9);hd=np.arctan2(t[0],t[1])
        if e['rk']<top[v]: sign(q,hd,1 if h01(j+v)<.18 else 0)
        elif e['rk']>=3 and h01(v)<.8: sign(q,hd,2)
# speed limits, bends, game
for i,e in enumerate(E):
    if e.get('drop') or e['rk']<3: continue
    l=LineString(e['xy'])
    for rev in(0,1):
        if e['ow'] and rev: continue
        m=LineString(e['xy'][::-1]) if rev else l;side=lambda d,o:(lambda pt:(pt[0]+np.array([-pt[1][1],pt[1][0]])*(e['w']/2+o),np.arctan2(-pt[1][0],-pt[1][1])))(along(m,d))
        if e['town']<.4 and l.length>90 and h01(i*3+rev)<.30: q,hd=side(25,1.);sign(q,hd,{50:5,70:6,100:7,30:4}.get(e['sp'],7 if h01(i)<.5 else 6))
        if e['town']<.3 and l.length>200 and h01(i*5+rev)<.14: q,hd=side(l.length*.4,1.);sign(q,hd,17 if h01(i*11)<.6 else 18)
        if e['town']>.6 and l.length>70 and h01(i*13+rev)<.12: q,hd=side(l.length*.5,.5);sign(q,hd,11,2.0)
        xy=np.array(m.coords);u=np.diff(xy,axis=0);a=np.arctan2(u[:,0],u[:,1]);da=np.angle(np.exp(1j*np.diff(a)));cs=np.r_[0,np.cumsum(np.hypot(*u.T))];k=0
        if e['town']<.4:
            w=np.convolve(da,np.ones(5),'same') if len(da)>5 else da;last=-1e9
            for k in range(len(w)):
                if abs(w[k])>.62 and cs[k]-last>140:
                    last=cs[k]
                    if cs[k]>75: q,hd=side(cs[k]-70,1.);sign(q,hd,8 if w[k]>0 else 9)
                    o=1 if w[k]>0 else -1 # boards on the outside of the bend, facing whoever arrives
                    for z in range(-2,3):
                        dd=cs[min(k+1,len(cs)-1)]+z*9
                        if 5<dd<l.length-5: p,t=along(m,dd);n=np.array([-t[1],t[0]])*-o*(-1);q=p+np.array([-t[1],t[0]])*(1 if o<0 else -1)*-1*(e['w']/2+2.);hh=np.arctan2(-t[0],-t[1]);sign(q,hh,20 if o>0 else 21,.9)
# --- town signs where a road enters a place, pointers at junctions between places
cells=[];idx={}
def text(kind,a,b=''):
    k=(kind,a,b)
    if k not in idx: idx[k]=len(cells);cells.append(k)
    return idx[k]
rb=res.boundary;nt=0;pol=[g for g in shapely.get_parts(res) if g.area>9000];PO=STRtree(pol);town_of={}
for i,g in enumerate(pol): c=[(Point(x,z).distance(g),n) for n,x,z,_,_ in PL];c.sort();town_of[i]=c[0][1] if c[0][0]<420 else None
seen=[]
for i,e in enumerate(E):
    if e.get('drop') or e['rk']<3: continue
    l=LineString(e['xy'])
    for j in PO.query(l,predicate='intersects'):
        if not town_of[j]: continue
        x=l.intersection(pol[j].boundary)
        for p in shapely.get_parts(x):
            if p.geom_type!='Point': continue
            if any(np.hypot(p.x-a,p.y-b)<160 for a,b in seen): continue
            d=l.project(p);c,t=along(l,d);ins=pol[j].contains(Point(c+t*6));t=t if ins else -t # t points into the place
            q=c+np.array([-t[1],t[0]])*(e['w']/2+1.5)
            if not clear(q,.6): continue
            seen.append((p.x,p.y));nt+=1;things.append((4,*q,np.arctan2(-t[0],-t[1]),text(0,town_of[j]),text(1,town_of[j])))
# the next place along each arm
def walk(j,k,v0):
    pq_=[(0,j,k)];vis=set();
    while pq_:
        d,j,k=heapq.heappop(pq_);e=E[j]
        if j in vis or d>16000: continue
        vis.add(j);l=e['g'].length;far=e['b'] if k==0 else e['a'];x,z=e['xy'][-1 if k==0 else 0]
        for i in PO.query(Point(x,z),predicate='intersects'):
            if town_of[i] and d+l>700: return town_of[i],(d+l)/1000
        for j2,k2 in adj[far]:
            if j2 not in vis and E[j2]['rk']>=3: heapq.heappush(pq_,(d+l,j2,k2))
    return None
npnt=0
for v,L in adj.items():
    A=[(j,k) for j,k in L if E[j]['rk']>=3 and not(E[j]['ow'] and k==1)]
    if len(A)<3: continue
    c=np.array(E[A[0][0]]['xy'][0 if A[0][1]==0 else -1])
    if any(np.hypot(*(c-s_))<70 for s_ in [x[1] for x in seen if isinstance(x[0],str)]): continue
    seen.append(('j',c));got=[]
    for j,k in A:
        w=walk(j,k,v)
        if w and w[0] not in [g[0] for g in got]: l=ends(j,k);_,t=along(l,min(12,l.length/2));got.append((w[0],w[1],t))
    if len(got)<2: continue
    wd=max(E[j]['w'] for j,_ in A);ts=np.array([along(ends(j,k),min(10,LineString(E[j]['xy']).length/2))[1] for j,k in A]);best=None
    for a in np.arange(0,2*np.pi,np.pi/16):
        u=np.array([np.cos(a),np.sin(a)]);s=max(ts@u);q=c+u*(wd*.9+4.5)
        if best is None or s<best[0]: best=(s,q)
    q=best[1]
    if not clear(q,.8): continue
    for m,(n,km,t) in enumerate(got[:4]): things.append((5,*q,np.arctan2(t[0],t[1]),text(2,n,str(max(1,round(km)))),m));npnt+=1
say('signs: town',nt,'pointers',npnt,'texts',len(cells))
# --- parked cars: car parks, kerbs, drives
CAR=[6,7,8,9,10];pk=pickle.load(open('roam/parked.pkl','rb'));cars=[p for p in pk if rng.random()<.30]
for e in E:
    if e.get('drop') or e['rk']!=2 or e['town']<.6 or e['w']<5.2: continue
    l=LineString(e['xy'])
    for d in np.arange(9,l.length-9,6.4):
        if rng.random()<.085: p,t=along(l,d);s=1 if rng.random()<.5 else -1;q=p+np.array([-t[1],t[0]])*s*(e['w']/2-.98);cars.append((*q,np.arctan2(t[0]*s,t[1]*s)*1. if True else 0,1))
dw=[g for g in shapely.get_parts(unary_union([Z['dw_pave'],Z['dw_asph'],Z['dw_grav']])) if g.area>21]
for g in dw:
    if rng.random()<.40:
        r=np.array(g.minimum_rotated_rectangle.exterior.coords);a,b=r[1]-r[0],r[2]-r[1];la,lb=np.hypot(*a),np.hypot(*b);d,ln,w=(a/la,la,lb) if la>lb else (b/lb,lb,la)
        if 2.6<w<5 and ln>6: c=r[:4].mean(0)+d*(ln/2-3.4)*(1 if rng.random()<.5 else -1);cars.append((*c,np.arctan2(*(d*(1 if rng.random()<.5 else -1))),1))
rd=Z['asph'];ok=[];P=np.array([c[:2] for c in cars]);i_,_=BT.query(shapely.buffer(shapely.points(P),1.25),predicate='intersects');bad=set(i_.tolist());from scipy.spatial import cKDTree;kt=cKDTree(P)
for a,b in kt.query_pairs(2.15): bad.add(b)
dh=shapely.distance(shapely.points(P),Z['hole']);n=0
for i,c in enumerate(cars):
    if i in bad or dh[i]<3: continue
    things.append((6+int(rng.choice(5,p=[.34,.14,.20,.18,.14])),c[0],c[1],c[2],int(rng.integers(0,1000))));n+=1
# --- benches, picnic tables, bus stops, letter boxes, hydrants, containers, poles
K={'bench':11,'picnic_table':12,'bus_stop':13,'post_box':14,'recycling':15,'power_pole':16,'information':17,'bollard':18,'power_tower':19,'fire_hydrant':20}
road=STRtree([LineString(e['xy']) for e in E]);m=Counter()
for k,g,r in TH['inf']:
    kk=K.get(k)
    if kk is None: continue
    c=g.centroid
    if not(X0+5<c.x<X0+NX*TS-5 and Z0+5<c.y<Z0+NZ*TS-5) or shapely.distance(Z['hole'],c)<1.5: continue
    j=road.query_nearest(c);j=j[0];l=LineString(E[j]['xy']);d=l.project(c);p,t=along(l,d);q=np.array([c.x,c.y]);v=q-p;ds=np.linalg.norm(v)
    if kk in(13,11,14,17) and ds<E[j]['w']/2+.7 and not E[j].get('drop'): s=np.sign(v@np.array([-t[1],t[0]])) or 1;q=p+np.array([-t[1],t[0]])*s*(E[j]['w']/2+1.35);v=q-p;ds=np.linalg.norm(v)
    if not clear(q,.4): continue
    things.append((kk,*q,np.arctan2(*(-v/max(ds,1e-6))),int(h01(len(things))*1000)));m[k]+=1
print('cars',n,dict(m));wires=[shapely.get_coordinates(g) for k,g,_ in TH['inf'] if k in('minor_line','power_line') and 'Line' in g.geom_type];say('things',len(things),'lines',len(lines),'wires',len(wires))
pickle.dump(dict(lines=lines,things=things,cells=cells,wires=wires,PL=PL),open('roam/props.pkl','wb'));say('saved')
