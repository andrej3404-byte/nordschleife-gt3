import pickle,numpy as np,json,cv2
from shapely.geometry import LineString;from shapely.ops import unary_union
import csv
O,lo,r,W,H=pickle.load(open('roam/corr.pkl','rb'));C=unary_union([g for g in O if g.area>200]);d=pickle.load(open('roam/net.pkl','rb'));E=d['E'];tr=np.array([[float(v) for v in q[1:4]] for q in list(csv.reader(open('../raw/nord/centreline.csv')))[1:]])
tr=tr.reshape(-1,3);L=LineString(tr[:,[0,2]]);res=[]
M=(1-np.unpackbits(np.load('roam/corrmask.npy'))[:W*H].reshape(H,W))*40+20;M=cv2.cvtColor(M.astype(np.uint8),cv2.COLOR_GRAY2BGR)
col={5:(60,60,255),4:(60,160,255),3:(60,230,255),2:(200,200,200),1:(200,120,120),0:(160,160,90)}
for e in E:
    p=((e['xy']-lo)/r).round().astype(int);cv2.polylines(M,[p.reshape(-1,1,2)],False,col[e['rk']],max(2,int(e['w']/r)))
    g=LineString(e['xy'])
    if g.intersects(C): 
        x=g.intersection(C).length;c=g.intersects(L)
        if c: k=g.intersection(L);k=k if k.geom_type=='Point' else k.centroid;i=np.hypot(tr[:,0]-k.x,tr[:,2]-k.y).argmin();j=np.hypot(*(e['xy']-[k.x,k.y]).T).argmin();res.append((e['c'],e['sub'],e['nm'] or e['rt'],e['br'],round(k.x),round(k.y),'s',i*5,'track-road %.1f'%(tr[i,1]-e['h'][j])))
print(len(res),'roads cross the track');print(*res,sep='\n');cv2.polylines(M,[((tr[:,[0,2]]-lo)/r).round().astype(int).reshape(-1,1,2)],True,(80,255,80),6);cv2.imwrite('shots/net.png',cv2.resize(M,(1500,int(1500*H/W)),interpolation=cv2.INTER_AREA))
