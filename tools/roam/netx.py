import pickle,json,numpy as np,sys,pyarrow.parquet as pq;sys.path.insert(0,'roam');from shapely import wkb;from shapely.geometry import LineString;from pyproj import Transformer;from geo import *
L=pickle.load(open('roam/plan.pkl','rb'));N=[''];ix={'':0};E=[]
for e in L['E']:
    if e.get('drop'): continue
    n=e['nm'] or e['rt'] or ''
    if n not in ix: ix[n]=len(N);N.append(n)
    p=np.round(np.array(LineString(e['xy']).simplify(.35).coords)*2).astype(int);d=np.diff(p,axis=0,prepend=[[0,0]]);E.append([int(e['rk']),ix[n],int(round(e['w']*10)),int(bool(e['ow']))+2*int(e['town']>.5),*d.ravel().tolist()])
I=Transformer.from_crs(4326,25832,always_xy=True);P=[]
for r in pq.read_table('roam/raw/division.parquet').to_pylist():
    if r['subtype']=='locality':
        g=wkb.loads(r['geometry']);e,n=I.transform(g.x,g.y);x,z=e-355107,5580564-n
        if X0<x<X0+NX*TS and Z0<z<Z0+NZ*TS: P.append([r['names']['primary'],round(x),round(z),r['population'] or 0])
json.dump(dict(n=N,e=E,p=P),open('/home/user/nordschleife/assets/roam/net.json','w'),separators=(',',':'),ensure_ascii=False);import os;print('roads',len(E),'places',len(P),os.path.getsize('/home/user/nordschleife/assets/roam/net.json')>>10,'KB')
