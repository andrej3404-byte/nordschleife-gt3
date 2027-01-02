import warnings;warnings.filterwarnings('ignore')
import numpy as np,pickle,pyarrow.parquet as pq,shapely,sys;sys.path.insert(0,'roam')
from shapely import wkb,STRtree;from shapely.ops import unary_union,transform as tr;from pyproj import Transformer;from geo import *;from collections import Counter
I=Transformer.from_crs(4326,25832,always_xy=True)
def loc(g): return tr(lambda x,y,z=None:(lambda e,n:(np.asarray(e)-355107,5580564-np.asarray(n)))(*I.transform(x,y)),g)
big=lambda g:max(g.geoms,key=lambda q:q.area) if hasattr(g,'geoms') else g
c=np.load('bldg/comp.npz');p=np.fromfile('bldg/p.raw',np.float32).reshape(-1,3).astype(float);t=np.fromfile('bldg/i.raw',np.uint32).reshape(-1,3);lt=c['lt'];o=np.argsort(lt,kind='stable');cut=np.searchsorted(lt[o],np.arange(lt.max()+2));A=p[t];tri=shapely.polygons(A[:,[0,1,2,0]][:,:,[0,2]]);ar=shapely.area(tri);B=[]
for b in range(lt.max()+1):
    i=o[cut[b]:cut[b+1]];i_=i[ar[i]>.02]
    if not len(i_): continue
    g=shapely.union_all(shapely.buffer(tri[i_],.03,join_style='mitre')).buffer(.25,join_style='mitre').buffer(-.28,join_style='mitre');g=big(g) if not g.is_empty else None
    if g is None or g.area<4: continue
    B.append(dict(src='lod2',b=b,poly=shapely.Polygon(g.exterior).simplify(.12),base=float(A[i,:,1].min()),top=float(A[i,:,1].max()),cls=None))
print('surveyed',len(B));T=STRtree([q['poly'] for q in B]);R=pq.read_table('roam/raw/building.parquet').to_pylist();skip=0;cl={}
for r in R:
    g=loc(wkb.loads(r['geometry']));g=big(g)
    if g.area<5 or not(X0+4<g.centroid.x<X0+NX*TS-4 and Z0+4<g.centroid.y<Z0+NZ*TS-4): continue
    hit=[j for j in T.query(g,predicate='intersects') if B[j]['poly'].intersection(g).area>.25*min(g.area,B[j]['poly'].area)]
    if hit:
        for j in hit: 
            if r['class'] or r['names']: B[j]['cls']=r['class'] or B[j]['cls'];B[j]['name']=(r['names'] or {}).get('primary')
        skip+=1;continue
    if r['is_underground']: continue
    B.append(dict(src='map',poly=shapely.Polygon(g.exterior).simplify(.15),h=r['height'],fl=r['num_floors'],cls=r['class'],sub=r['subtype'],name=(r['names'] or {}).get('primary')))
M=[q for q in B if q['src']=='map'];print('matched',skip,'from the map only',len(M),'areas',np.percentile([q['poly'].area for q in M],[5,25,50,75,95]).round(),'corners',np.percentile([len(q['poly'].exterior.coords)-1 for q in M],[50,90,99]),Counter(q['cls'] for q in M).most_common(14))
print([ (q['name'],q['cls'],q['src'],[round(v) for v in q['poly'].centroid.coords[0]]) for q in B if q.get('name')][:70]);pickle.dump(B,open('roam/bld.pkl','wb'))
