import pickle,sys,numpy as np,cv2,shapely
from shapely.geometry import box
x0,z0,w,o=float(sys.argv[1]),float(sys.argv[2]),float(sys.argv[3]),sys.argv[4];S=1300/w;Z=pickle.load(open('roam/plan.pkl','rb'))['Z'];C=dict(forest=(50,95,45),scrub=(70,120,70),field=(90,150,175),lawn=(95,165,105),mown=(85,175,95),pitch=(60,190,90),play=(150,200,220),water=(190,130,60),track=(95,125,150),yard=(150,150,160),park=(120,110,110),foot=(190,190,200),dw_grav=(130,150,165),dw_asph=(85,85,90),dw_pave=(120,130,165),walk=(190,190,190),kerb=(245,245,245),grav=(120,140,160),pave=(140,120,170),asph=(70,66,64),hole=(70,40,150),build=(60,70,190))
im=np.full((1300,1300,3),(80,150,110),np.uint8);b=box(x0,z0,x0+w,z0+w)
for k,c in C.items():
    for g in shapely.get_parts(shapely.make_valid(Z[k]).intersection(b)):
        if g.geom_type!='Polygon' or g.is_empty: continue
        f=lambda r:np.ascontiguousarray(((np.array(r.coords)[:,:2]-[x0,z0])*S*16).round().astype(np.int32)).reshape(-1,1,2);cv2.fillPoly(im,[f(g.exterior)]+[f(r) for r in g.interiors],c,cv2.LINE_AA,4)
cv2.imwrite(o,im)
