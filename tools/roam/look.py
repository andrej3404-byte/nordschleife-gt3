import numpy as np,pyarrow.parquet as pq
from shapely import wkb;from collections import Counter
p=np.fromfile('bldg/gp.raw',np.float32).reshape(-1,3);t=np.fromfile('bldg/gi.raw',np.uint32).reshape(-1,3);a=p[t];e=np.linalg.norm(a[:,1][:,[0,2]]-a[:,0][:,[0,2]],axis=1);u=a[:,1]-a[:,0];v=a[:,2]-a[:,0];ar=np.abs(u[:,0]*v[:,2]-u[:,2]*v[:,0])/2
print('terrain edge length percentiles',np.percentile(e,[5,25,50,75,95]).round(1),'area km2',ar.sum()/1e6)
c=a.mean(1);H,_,_=np.histogram2d(c[:,0],c[:,2],bins=[14,12],range=[[-7150,6900],[-6300,5620]]);print(H.astype(int).T)
R=lambda n:pq.read_table(f'roam/raw/{n}.parquet').to_pylist()
b=R('building');print('height known',sum(1 for r in b if r['height']),'floors',sum(1 for r in b if r['num_floors']),'roof',Counter(r['roof_shape'] for r in b).most_common(5),'class',Counter(r['class'] for r in b).most_common(22))
print('INFRA',Counter(r['class'] for r in R('infrastructure')).most_common(34));print('USE',Counter(r['class'] for r in R('land_use')).most_common(30));print('LAND',Counter(r['class'] for r in R('land')).most_common(20))
s=R('segment');print('SURF',Counter((r['road_surface'] or [{}])[0].get('value') for r in s if r['class'] not in('track','path')).most_common(8));print([r['speed_limits'] for r in s if r['speed_limits']][:1]);print('widths',sum(1 for r in s if r['width_rules']),'flags',Counter(f for r in s for q in (r['road_flags'] or []) for f in q['values']).most_common(8))
