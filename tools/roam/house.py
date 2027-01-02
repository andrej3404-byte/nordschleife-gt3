import warnings;warnings.filterwarnings('ignore')
import numpy as np,pickle,shapely,sys,json,time,os;sys.path.insert(0,'roam');import surf;from geo import *
from shapely import STRtree;from shapely.geometry import Polygon,Point,LineString,box;from shapely.ops import nearest_points;from shapely import affinity;import pyarrow.parquet as pq;from shapely import wkb;from pyproj import Transformer;from collections import Counter,defaultdict
t0=time.time();B=pickle.load(open('roam/bld.pkl','rb'));E=surf.E;res=surf.res;T=STRtree([q['poly'] for q in B]);RL=[LineString(e['xy']) for e in E];RT=STRtree(RL);h01=lambda k:((int(k)*2654435761)%2**32)/2**32
# surveyed shape of roofs: eaves, ridge, direction of the ridge
c=np.load('bldg/comp.npz');P=np.fromfile('bldg/p.raw',np.float32).reshape(-1,3).astype(float);I=np.fromfile('bldg/i.raw',np.uint32).reshape(-1,3);lt=c['lt'];o=np.argsort(lt,kind='stable');cut=np.searchsorted(lt[o],np.arange(lt.max()+2));A=P[I];FN=np.cross(A[:,1]-A[:,0],A[:,2]-A[:,0]);AR=np.linalg.norm(FN,axis=1)/2;NR=FN/np.maximum(AR[:,None]*2,1e-9);HI=A[:,:,1].max(1);LO=A[:,:,1].min(1);CN=A.mean(1)
par=STRtree(shapely.points(CN[:,[0,2]]))
def lod(q):
    i=par.query(q['poly'].buffer(.3),predicate='contains');i=i[(HI[i]>q['base']-.5)&(AR[i]>.01)];w=i[np.abs(NR[i,1])<.25];r=i[np.abs(NR[i,1])>.25]
    if not len(w) or not len(r): return None
    od=np.argsort(HI[w]);cs=np.cumsum(AR[w][od]);eav=HI[w][od][np.searchsorted(cs,cs[-1]*.45)];n=NR[r]*np.sign(NR[r][:,1:2]);a=AR[r];slope=np.arccos(np.clip((np.abs(n[:,1])*a).sum()/a.sum(),0,1));return dict(eav=eav,top=HI[i].max(),n=n,a=a,slope=np.degrees(slope),base=LO[w].min())
def rects(g):
    mr=g.minimum_rotated_rectangle;k=np.array(mr.exterior.coords)[:4];e=k[1]-k[0];f=k[2]-k[1];an=np.arctan2(*(e if np.hypot(*e)>=np.hypot(*f) else f)[::-1]);R=affinity.rotate(g,-np.degrees(an),origin=(0,0));p=np.array(R.exterior.coords)[:-1]
    def cl(v):
        v=np.sort(v);o=[[v[0]]]
        for x in v[1:]: (o[-1].append(x) if x-o[-1][-1]<.55 else o.append([x]))
        return np.array([np.mean(q) for q in o])
    xs,ys=cl(p[:,0]),cl(p[:,1]);b=R.bounds
    if len(xs)>15: xs=np.linspace(b[0],b[2],max(3,int((b[2]-b[0])/2.5)+1))
    if len(ys)>15: ys=np.linspace(b[1],b[3],max(3,int((b[3]-b[1])/2.5)+1))
    if len(xs)<2 or len(ys)<2: return [],an,0
    shapely.prepare(R);X,Y=len(xs)-1,len(ys)-1;cells=shapely.box(np.repeat(xs[:-1],Y),np.tile(ys[:-1],X),np.repeat(xs[1:],Y),np.tile(ys[1:],X));cov=(shapely.area(shapely.intersection(cells,R))/np.maximum(shapely.area(cells),1e-6)).reshape(X,Y);M=cov>.5;out=[];W=np.diff(xs);H=np.diff(ys);tot=R.area
    while M.any() and len(out)<7:
        best=(0,)
        for a in range(X):
            col=np.ones(Y,bool)
            for d in range(a,X):
                col&=M[a_:=d] if d>a else M[a]
                if not col.any(): break
                w=xs[d+1]-xs[a];j=0
                while j<Y:
                    if col[j]:
                        k=j
                        while k+1<Y and col[k+1]: k+=1
                        s=w*(ys[k+1]-ys[j]);s2=s*min(1,min(w,ys[k+1]-ys[j])/3.)
                        if s2>best[0]: best=(s2,a,d,j,k,s)
                        j=k+1
                    else: j+=1
        if best[0]<(3 if out else .1): break
        _,a,d,j,k,s=best;M[a:d+1,j:k+1]=False;out.append((xs[a],ys[j],xs[d+1],ys[k+1]))
    U=shapely.union_all([box(*r) for r in out]);iou=U.intersection(R).area/max(U.union(R).area,1e-6);return out,an,iou
# real shops and inns, by kind only
KI={'bakery':1,'butcher':2,'cafe':3,'coffee':3,'ice_cream':3,'restaurant':4,'pub':4,'bar':4,'hotel':5,'lodging':5,'bed_and_breakfast':5,'guest_house':5,'pharmacy':6,'book':7,'florist':8,'flower':8,'clothing':9,'fashion':9,'shoe':9,'hair':10,'beauty':10,'salon':10,'bank':11,'supermarket':12,'grocery':12,'optic':13,'eyewear':13,'gas_station':14,'bicycle':15,'auto':15,'motorcycle':15}
IT=Transformer.from_crs(4326,25832,always_xy=True);shop={}
for r in pq.read_table('roam/raw/place.parquet').to_pylist():
    cat=str(r['basic_category'] or '')+' '+str((r['taxonomy'] or {}).get('primary') or '');k=next((v for n,v in KI.items() if n in cat),0)
    if not k or (r['confidence'] or 0)<.4: continue
    g=wkb.loads(r['geometry']);e,n=IT.transform(g.x,g.y);pt=Point(e-355107,5580564-n);j=T.query_nearest(pt,max_distance=22);j=[i for i in j if B[i]['poly'].area>45]
    if j: shop.setdefault(j[0],k)
print('shops and inns',Counter(shop.values()));rec=defaultdict(list);keep=[];N=Counter();segs=defaultdict(list);err=[]
CASTLE=next(g for k,g,r in pickle.load(open('roam/things.pkl','rb'))['inf'] if k=='city_wall' and g.area>2000).buffer(4)
for n,q in enumerate(B):
    g=q['poly'];a=g.area;cx,cz=g.centroid.x,g.centroid.y;cls=q.get('cls') or '';L=lod(q) if q['src']=='lod2' and q['top']-q['base']>2 else None
    R,an,iou=rects(g);bx,bz=int((cx-X0)//1024),int((cz-Z0)//1024);C=(X0+bx*1024+512,Z0+bz*1024+512);seg=lambda p:segs[bx,bz].append(p)
    if a>150 and CASTLE.intersection(g).area>.4*a: N['castle, built by hand']+=1;continue
    special=q['src']=='lod2' and q['top']-q['base']>2 and (cls in('church','chapel','cathedral','grandstand','stadium','castle','parking') or a>620 or iou<.72 and a>60 or L and L['top']-L['base']>15.5)
    if special or not R:
        if q['src']=='lod2': keep.append(n);N['surveyed mesh']+=1;[seg(p) for p in [np.array(g.simplify(.3).exterior.coords)]]
        continue
    if a<7: continue
    # heights
    hc=surf.height(np.array(g.simplify(.5).exterior.coords)[:-1])[0];lo,hi=hc.min(),hc.max();r01=h01(n+5);u=Counter()
    j=[i for i in RT.query(g,predicate='dwithin',distance=60) if not E[i].get('drop')];rd=min(j,key=lambda i:g.distance(RL[i])) if j else -1;town=res.contains(g.centroid);big=max(R,key=lambda s:(s[2]-s[0])*(s[3]-s[1]));bw=min(big[2]-big[0],big[3]-big[1]);bl=max(big[2]-big[0],big[3]-big[1]);garage=cls in('garage','garages','carport') or a<46 and bw<6.5
    typ=5 if cls=='roof' or cls=='carport' else 1 if garage and a<150 and cls not in('shed','cabin') else 3 if a>420 or cls in('industrial','commercial','warehouse','factory','hangar') and a>160 else 2 if cls in('barn','farm_auxiliary','shed','stable','cowshed','greenhouse') or not town and a<110 and cls!='house' else 0
    if n in shop and typ in(0,3) : typ=4
    if typ==5 and a<9: continue
    y0=float(np.median(hc))+.18 if hi-lo<1.2 else lo+(hi-lo)*.62+.1
    if L: eave=L['eav']-y0;top=L['top']-y0;roof=2 if L['slope']<9 or top-eave<.5 else 0
    else:
        H=q.get('h');st=1+(a>65)+(a>150 and r01<.5) if typ in(0,4) else 1;eave={0:2.75*st+.5+.5*r01,4:2.85*max(st,2)+.6,1:2.45,2:3.+2.2*r01*(a>60),3:5.2+2.5*r01,5:2.7}[typ]
        if H and typ!=5: eave=max(2.2,min(H-(bw*.42 if typ!=3 else .8),11)) if H>4.5 else max(2.2,H)
        pit=np.tan(np.radians(36+12*r01 if typ in(0,4) else 30 if typ==2 else 9 if typ==3 else 22));top=eave+bw/2*pit;roof=2 if typ==5 or typ==1 and r01<.62 or typ==3 and bw>34 else 0
        if typ==0 and r01>.90 and .7<bw/bl: roof=1
    eave=float(np.clip(eave,2.1,14));top=float(np.clip(top,eave+.0,eave+9.5))
    if typ in(0,4) and L is None and eave<2.6: eave=2.7
    nr=nearest_points(g,RL[rd])[1] if rd>=0 else Point(cx,cz+30);door=None;out=[];ca,sa=np.cos(an),np.sin(an);order=sorted(R,key=lambda s:-(s[2]-s[0])*(s[3]-s[1]))
    for m,s in enumerate(order):
        w,d=s[2]-s[0],s[3]-s[1];x,y=(s[0]+s[2])/2,(s[1]+s[3])/2;ang=an;hl,hw=w/2,d/2;swap=False
        # which way the ridge runs: as surveyed, else along the longer side; a wing's ridge runs into the main house
        if L and len(L['a']): ux=np.array([ca,sa]);vx=np.array([-sa,ca]);nu=(np.abs(L['n'][:,[0,2]]@ux)*L['a']).sum();nv=(np.abs(L['n'][:,[0,2]]@vx)*L['a']).sum();swap=(nu>nv) if m==0 and max(nu,nv)>1.25*min(nu,nv) else d>w
        else: swap=d>w
        e0=e1=0.
        if m:
            M0=order[0];tx=max(M0[0]-s[2],s[0]-M0[2]);ty=max(M0[1]-s[3],s[1]-M0[3])
            if tx>-.3 and tx<.6 and w>.45*d: swap=False
            elif ty>-.3 and ty<.6 and d>.45*w: swap=True
            if not swap and -.3<tx<.6: e=(M0[2]-M0[0])/2;(e0,e1)=(0,e) if M0[0]>=s[2]-.6 else (e,0)
            if swap and -.3<ty<.6: e=(M0[3]-M0[1])/2;(e0,e1)=(0,e) if M0[1]>=s[3]-.6 else (e,0)
        if swap: ang=an+np.pi/2;hl,hw=hw,hl
        wx,wz=x*ca-y*sa,x*sa+y*ca;ua=np.array([np.cos(ang),np.sin(ang)]);va=np.array([-ua[1],ua[0]])
        # four walls: 0 +L end, 1 -L end, 2 +W side, 3 -W side; sixteen checks along each
        masks=[];gr=[]
        for sd in range(4):
            nrm,tan,off,half=(ua,va,hl,hw) if sd==0 else (-ua,va,hl,hw) if sd==1 else (va,ua,hw,hl) if sd==2 else (-va,ua,hw,hl);t=(np.arange(16)+.5)/16*2-1;pt=np.array([wx,wz])+nrm*(off+.75)+tan*(t*half)[:,None];sp=shapely.points(pt);bad=np.zeros(16,bool)
            ii,jj=T.query(sp,predicate='intersects')
            for a_,b_ in zip(ii,jj):
                if b_!=n: bad[a_]=True
                elif g.contains(sp[a_]): bad[a_]=True
            masks.append(int((bad*(1<<np.arange(16))).sum()));mid=np.array([wx,wz])+nrm*off
            if not bad[6:10].all(): D=np.hypot(*(mid-[nr.x,nr.y]))-(nrm@(np.array([nr.x,nr.y])-mid)>0)*4;door=min(door,(D,m,sd)) if door else (D,m,sd)
            if sd<2: gr+=[mid+tan*half,mid-tan*half]
        gh=surf.height(np.array(gr))[0]-y0;s_=1. if m==0 else .92 if (w*d)>.5*(order[0][2]-order[0][0])*(order[0][3]-order[0][1]) else .78 if typ in(0,4) else 1.
        ev=eave*(1 if m==0 else max(.62,min(1,s_))) if eave>3.6 or m==0 else eave;rise=(top-eave)*min(1,hw/max(1e-3,bw/2));out+=[round((wx-C[0])*50),round((wz-C[1])*50),round(float(ang)*1000),round(hl*50),round(hw*50),round(ev*50),round(rise*50) if roof!=2 else 0,round(e0*50),round(e1*50),*masks,*[int(np.clip(round(v*20),-400,400)) for v in gh]]
        k=np.array([wx,wz])+ua*hl*np.array([[1],[1],[-1],[-1],[1]])+va*hw*np.array([[1],[-1],[-1],[1],[1]]);seg(k)
    dist=np.hypot(nr.x-cx,nr.y-cz);core=np.hypot(cx+2262,cz+2640);old=1 if core<230 else 2 if core<520 else 0
    rec[bx,bz].append([typ,n%65536,round(y0*50),roof,len(order),door[1] if door else 0,door[2] if door else 0,shop.get(n,0),old,int(max(0,E[rd]['rk'])) if rd>=0 else 0]+out);N[typ]+=1
os.makedirs('roam/rec',exist_ok=True)
for k,v in rec.items(): json.dump(v,open('roam/rec/%02d_%02d.json'%k,'w'),separators=(',',':'))
pickle.dump(dict(keep=keep,segs=dict(segs)),open('roam/house.pkl','wb'));print(N,'kept',len(keep),'bytes',sum(os.path.getsize('roam/rec/'+f) for f in os.listdir('roam/rec')),round(time.time()-t0),'s')
