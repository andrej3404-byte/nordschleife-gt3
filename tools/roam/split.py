import warnings;warnings.filterwarnings('ignore')
import numpy as np,pickle,shapely,sys,time;sys.path.insert(0,'roam');from multiprocessing import Pool;from shapely.geometry import Polygon;from shapely.ops import unary_union;from geo import *
t0=time.time();Z=None
def po(g): L=[q for q in shapely.get_parts(shapely.get_parts(shapely.make_valid(g))) if q.geom_type=='Polygon' and q.area>1e-3];return unary_union(L) if L else Polygon()
def one(k):
    g=Z[k];o={}
    if k=='build': g=g.buffer(-.3).simplify(.4)
    if k=='asph': o['asph']=cut(g);o['kface']=cut(shapely.set_precision(g.buffer(.03,quad_segs=2),.005));return o
    o['ktop' if k=='kerb' else k]=cut(g);return o
def cut(g):
    r={}
    for a in range(NX):
        c=shapely.clip_by_rect(g,X0+a*TS-.0,Z0-5,X0+(a+1)*TS,Z0+NZ*TS+5)
        if c.is_empty: continue
        for b in range(NZ):
            q=shapely.clip_by_rect(c,X0+a*TS,Z0+b*TS,X0+(a+1)*TS,Z0+(b+1)*TS)
            if not q.is_empty:
                q=po(q)
                if not q.is_empty: r[a,b]=q
    return r
if __name__=='__main__':
    Z=pickle.load(open('roam/plan.pkl','rb'))['Z'];ks=sorted(Z,key=lambda k:-shapely.get_num_coordinates(Z[k]));O={}
    with Pool(4) as p:
        for o in p.imap_unordered(one,ks): O.update(o)
    pickle.dump(O,open('roam/split.pkl','wb'));print({k:len(v) for k,v in O.items()},round(time.time()-t0,1),'s')
