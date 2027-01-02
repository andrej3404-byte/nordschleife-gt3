import numpy as np,pickle,json,glob,warnings;warnings.filterwarnings('ignore')
from PIL import Image;from shapely.geometry import LineString,Polygon,MultiPolygon,box;from shapely.ops import unary_union,polygonize,linemerge;import shapely
Image.MAX_IMAGE_PIXELS=None
for f in sorted(glob.glob('/home/user/nordschleife/assets/tex/terrain_photo*')): print(f[-20:],Image.open(f).size,end=' ')
p=np.fromfile('bldg/gp.raw',np.float32).reshape(-1,3).astype(float);t=np.fromfile('bldg/gi.raw',np.uint32).reshape(-1,3)
k=np.round(p[:,[0,2]]*50).astype(np.int64);_,i,inv=np.unique(k,axis=0,return_index=True,return_inverse=True);q=p[i];T=inv.ravel()[t];e=np.sort(np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]),axis=1);u,c=np.unique(e,axis=0,return_counts=True);b=u[c==1];print('\nunique',len(q),'border edges',len(b))
L=linemerge([LineString(q[x][:,[0,2]]) for x in b]);L=list(L.geoms) if hasattr(L,'geoms') else [L];L.sort(key=lambda g:-g.length);print('loops',len(L),[(round(g.length),g.is_ring,[round(v) for v in g.bounds]) for g in L[:8]])
pickle.dump(dict(q=q,T=T,b=b,loops=[np.array(g.coords) for g in L]),open('roam/tin.pkl','wb'))
