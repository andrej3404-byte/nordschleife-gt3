# reads only the parts of the Overture files that lie in our map, over plain HTTPS ranges
import sys,io,re,json,ssl,time,urllib.request,urllib.parse,concurrent.futures as cf
import pyarrow.parquet as pq,pyarrow as pa,pyarrow.compute as pc
from pyproj import Transformer
T=Transformer.from_crs(25832,4326,always_xy=True);X0,X1,Z0,Z1=-7150,6900,-6300,5620;c=[T.transform(355107+x,5580564-z) for x in(X0,X1) for z in(Z0,Z1)];BB=(min(p[0] for p in c),min(p[1] for p in c),max(p[0] for p in c),max(p[1] for p in c));print('box',[round(v,4) for v in BB])
H='https://overturemaps-us-west-2.s3.amazonaws.com/';REL='release/2026-12-16.0/';theme,typ=sys.argv[1:3]
def get(u,h={}):
    for k in range(5):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers=h),timeout=60)
        except Exception as e:
            if k==4: raise
            time.sleep(1+k)
class F(io.RawIOBase):
    def __init__(s,key,size): s.u=H+key;s.n=size;s.p=0;s.b={}
    def readable(s): return True
    def seekable(s): return True
    def tell(s): return s.p
    def size(s): return s.n
    def seek(s,o,w=0): s.p=o if w==0 else s.p+o if w==1 else s.n+o;return s.p
    def read(s,n=-1):
        if n is None or n<0: n=s.n-s.p
        if n==0: return b''
        r=get(s.u,{'Range':f'bytes={s.p}-{s.p+n-1}'}).read();s.p+=len(r);return r
keys=[];tok=''
while True:
    r=get(H+'?list-type=2&prefix='+REL+f'theme={theme}/type={typ}/'+(('&continuation-token='+urllib.parse.quote(tok)) if tok else '')).read().decode();keys+=[(k,int(n)) for k,n in re.findall(r'<Key>([^<]+)</Key>.*?<Size>(\d+)</Size>',r)];m=re.search(r'<NextContinuationToken>([^<]+)',r)
    if not m: break
    tok=m[1]
print(len(keys),'files',sum(n for _,n in keys)>>30,'GB');cache=f'roam/raw/foot_{typ}.json'
def foot(k):
    f=pq.ParquetFile(F(*k));md=f.metadata;ix={md.schema.column(i).path:i for i in range(md.num_columns)};o=[]
    for g in range(md.num_row_groups):
        q=md.row_group(g);s=lambda n,a:getattr(q.column(ix[n]).statistics,a)
        if s('bbox.xmin','min')<=BB[2] and s('bbox.xmax','max')>=BB[0] and s('bbox.ymin','min')<=BB[3] and s('bbox.ymax','max')>=BB[1]: o.append(g)
    return k,o,f
t=time.time();L=[]
with cf.ThreadPoolExecutor(24) as ex:
    for k,o,f in ex.map(foot,keys):
        if o: L.append((k,o,f))
print('hits',[(k[0][-60:],len(o)) for k,o,f in L],round(time.time()-t),'s')
def rows(a):
    k,g=a;t=pq.ParquetFile(F(*k)).read_row_group(g);b=t['bbox'].combine_chunks();m=pc.and_(pc.and_(pc.less_equal(pc.struct_field(b,'xmin'),BB[2]),pc.greater_equal(pc.struct_field(b,'xmax'),BB[0])),pc.and_(pc.less_equal(pc.struct_field(b,'ymin'),BB[3]),pc.greater_equal(pc.struct_field(b,'ymax'),BB[1])));return t.filter(m)
with cf.ThreadPoolExecutor(8) as ex: R=list(ex.map(rows,[(k,g) for k,o,f in L for g in o]))
t_=pa.concat_tables(R,promote_options='default');pq.write_table(t_,f'roam/raw/{typ}.parquet');print(typ,t_.num_rows,'rows',t_.column_names)
