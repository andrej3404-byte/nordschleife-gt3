# every building of the region in its plainest form, for the distance
import json,os,pickle,numpy as np,sys;sys.path.insert(0,'roam');from geo import *
O=[]
for f in sorted(os.listdir('roam/rec')):
    bx,bz=int(f[:2]),int(f[3:5]);cx,cz=X0+bx*1024+512,Z0+bz*1024+512
    for r in json.load(open('roam/rec/'+f)):
        q=[r[0],r[1],round(r[2]/5),r[3],r[8]];P=[];p=10
        for i in range(r[4]): g=r[p:p+17];p+=17;P+=[round((g[0]/50+cx)*10),round((g[1]/50+cz)*10),g[2],round(g[3]/5),round(g[4]/5),round(g[5]/5),round(g[6]/5)]
        O.append(q+P)
B=pickle.load(open('roam/bld.pkl','rb'))
for n in pickle.load(open('roam/house.pkl','rb'))['keep']:
    b=B[n];k=np.array(b['poly'].minimum_rotated_rectangle.exterior.coords)[:4];c=k.mean(0);u,v=k[1]-k[0],k[2]-k[1];lu,lv=np.hypot(*u),np.hypot(*v)
    if lu<lv: u,lu,lv=v,lv,lu
    f=min(1,b['poly'].area/max(1,lu*lv));h=b['top']-b['base'];lv*=f;O.append([7,n,round((b['base']-.3)*10),0 if h>5 and lv<30 else 2,0,round(c[0]*10),round(c[1]*10),round(float(np.arctan2(u[1],u[0]))*1000),round(lu*5),round(lv*5),round(h*(6.5 if lv<30 else 10)),round(h*3.5) if lv<30 else 0])
json.dump(O,open('/home/user/nordschleife/assets/roam/houses.json','w'),separators=(',',':'));print('far houses',len(O),os.path.getsize('/home/user/nordschleife/assets/roam/houses.json')>>10,'KB')
