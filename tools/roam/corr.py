import numpy as np,pickle,cv2,time
from shapely.geometry import Polygon;t0=time.time();G=[]
for m in('ground_grass','ground_bank','ground_forest','road_asphalt','runoff_asphalt','road_concrete','road_brick','kerb_paint','kerb_concrete','kerb_rows','gravel_trap'): G.append(np.fromfile(f'roam/circ/{m}.f32',np.float32).reshape(-1,3,3))
Q=np.concatenate(G);lo=Q[:,:,[0,2]].min((0,1))-20;hi=Q[:,:,[0,2]].max((0,1))+20;r=.5;W,H=((hi-lo)/r).astype(int)+1;print('box',lo,hi,W,H);M=np.zeros((H,W),np.uint8);q=((Q[:,:,[0,2]]-lo)/r*16).round().astype(np.int32)
for a in np.array_split(q,len(q)//20000):
    for t in a: cv2.fillConvexPoly(M,t,1,lineType=8,shift=4)
M=cv2.morphologyEx(M,cv2.MORPH_CLOSE,np.ones((5,5),np.uint8));np.save('roam/corrmask.npy',np.packbits(M));C,h=cv2.findContours(M,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_NONE);h=h[0];print(len(C),'contours',round(time.time()-t0,1),'s');out=[]
for i,c in enumerate(C):
    if h[i][3]<0 and len(c)>40:
        e=c[:,0]*r+lo;ho=[C[j][:,0]*r+lo for j in range(len(C)) if h[j][3]==i and len(C[j])>=12];P=Polygon(e,ho).buffer(0);out+=list(P.geoms) if hasattr(P,'geoms') else [P]
out.sort(key=lambda g:-g.area);print([(round(g.area),[round(Polygon(x).area) for x in g.interiors][:12]) for g in out[:6]]);pickle.dump((out,lo,r,W,H),open('roam/corr.pkl','wb'))
