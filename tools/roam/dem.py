import numpy as np,io,urllib.request,math,concurrent.futures as cf
from PIL import Image;from pyproj import Transformer
T=Transformer.from_crs(25832,4326,always_xy=True);p=np.fromfile('bldg/gp.raw',np.float32).reshape(-1,3).astype(float)
def tiles(Z):
    xs=[-7200,6950];zs=[-6350,5670];c=[T.transform(355107+x,5580564-z) for x in xs for z in zs];f=lambda lo,la:((lo+180)/360*2**Z,(1-math.asinh(math.tan(math.radians(la)))/math.pi)/2*2**Z);q=[f(*k) for k in c];x0,x1=int(min(a for a,_ in q)),int(max(a for a,_ in q));y0,y1=int(min(b for _,b in q)),int(max(b for _,b in q));M=np.zeros(((y1-y0+1)*256,(x1-x0+1)*256),np.float32)
    def g(k): x,y=k;b=urllib.request.urlopen(f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{Z}/{x}/{y}.png',timeout=60).read();a=np.asarray(Image.open(io.BytesIO(b)).convert('RGB')).astype(np.float32);M[(y-y0)*256:(y-y0+1)*256,(x-x0)*256:(x-x0+1)*256]=a[...,0]*256+a[...,1]+a[...,2]/256-32768
    L=[(x,y) for x in range(x0,x1+1) for y in range(y0,y1+1)]
    with cf.ThreadPoolExecutor(16) as ex: list(ex.map(g,L))
    return M,x0,y0,Z,len(L)
from scipy.ndimage import map_coordinates
def sample(D,x,z): M,x0,y0,Z,_=D;lo,la=T.transform(355107+np.asarray(x),5580564-np.asarray(z));u=((lo+180)/360*2**Z-x0)*256-.5;v=((1-np.arcsinh(np.tan(np.radians(la)))/np.pi)/2*2**Z-y0)*256-.5;return map_coordinates(M,[v,u],order=1,mode='nearest')-329.79
if __name__=='__main__':
    for Z in(13,14): 
        D=tiles(Z);np.savez(f'roam/raw/dem{Z}.npz',M=D[0],o=D[1:4]);r=sample(D,p[:,0],p[:,2])-p[:,1];print('zoom',Z,D[4],'tiles',D[0].shape,'error mean %.1f median %.1f'%(r.mean(),np.median(r)),'percentiles',np.percentile(r,[5,25,75,95]).round(1))
    import pyarrow.parquet as pq;from shapely import wkb;I=Transformer.from_crs(4326,25832,always_xy=True)
    for r in pq.read_table('roam/raw/division.parquet').to_pylist():
        if r['subtype']=='locality': g=wkb.loads(r['geometry']);e,n=I.transform(g.x,g.y);print(r['names']['primary'],int(e-355107),int(5580564-n),end=' | ')
