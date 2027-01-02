import warnings;warnings.filterwarnings('ignore')
import numpy as np,pickle,shapely,sys,os,json,time;sys.path.insert(0,'roam');from geo import *;from shapely import STRtree;from multiprocessing import Pool
ORDER=['asph','pave','grav','kface','ktop','walk','foot','dw_pave','dw_asph','dw_grav','court','build','park','yard','water','track','pitch','play','forest','scrub','field','mown','lawn','meadow'];LI={k:i for i,k in enumerate(ORDER)}
MAT=dict(asph='l_asph',dw_asph='l_asph',park='l_asph',yard='l_asph',pave='l_cobble',court='l_court',dw_pave='l_court',walk='l_slab',foot='l_slab',ktop='l_kerb',grav='l_track',dw_grav='l_track',track='l_track',play='l_track',lawn='l_grass',mown='l_grass',pitch='l_grass',meadow='l_grass',scrub='l_grass',forest='l_forest',water='l_water')
VT=np.dtype([('p','<f4',3),('n','i1',4),('uv','<f4',2),('sd','<i2',2),('c','u1',4)])
def pack(p,n,uv,sd,c):
    v=np.zeros(len(p),VT);v['p']=p;v['n'][:,:3]=np.clip(np.round(n*127),-127,127);v['uv']=uv;v['sd'][:,0]=np.clip(np.round(sd[:,0]*32),-32767,32767);v['sd'][:,1]=np.clip(np.round(sd[:,1]*256),-32767,32767);v['c']=np.clip(np.round(c*255),0,255);return v
def nrm(a): return a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-9)
h01=lambda k:((np.asarray(k,np.int64)*2654435761)%2**32)/2**32
_s=None
def init():
    global _s,_e;import surf;_e=surf.SB[:,5].astype(int);L=pickle.load(open('roam/plan.pkl','rb'));T=pickle.load(open('roam/things.pkl','rb'));_s=(L['E'],T['fields'],STRtree([g for _,g in T['fields']]),pickle.load(open('roam/house.pkl','rb'))['segs'],prop())
def groups(tx,tz):
    E,FL,FT,_,_=_s;f='roam/t/%02d_%02d.npz'%(tx,tz)
    if not os.path.exists(f): return []
    d=np.load(f);q,h,tr,lab,ex,ne,la=[d[k] for k in('q','h','tr','lab','ex','ne','la')];P=np.c_[q[:,0],h,q[:,1]];a=P[tr];fn=np.cross(a[:,1]-a[:,0],a[:,2]-a[:,0]);s=np.sign(fn[:,1]+1e-12);fn*=s[:,None];tr=np.where((s<0)[:,None],tr[:,[0,2,1]],tr);N=np.zeros_like(P);soft=lab!=LI['kface']
    for k in range(3): np.add.at(N,tr[soft][:,k],fn[soft])
    N=nrm(N+[0,1e-9,0]);o=[];en=_e[np.where(ne>=0,ne,0)];cen=q[tr].mean(1)
    def add(m,t,tone,sd=None,norm=None,key=None):
        u,inv=np.unique(t,return_inverse=True);sdv=np.zeros((len(u),2)) if sd is None else sd[u];o.append((m,pack(P[u],N[u],np.zeros((len(u),2)),sdv,tone[u]),inv.reshape(-1,3).astype(np.uint32)))
    n=len(q);one=np.ones((n,4));edge=np.c_[np.minimum(ex,60),np.zeros(n)]
    rk=np.array([e['rk'] for e in E]);ed=np.array([e.get('_',0) for e in E]);col=np.array([ .80 if r>=4 else .84 if r==3 else .90 if r==2 else .96 for r in rk])+(h01(np.arange(len(E)))-.5)*.10;wrm=(h01(np.arange(len(E))+77)-.5)*.05;ta=one.copy();c=col[en];ta[:,0]=c+wrm[en];ta[:,1]=c;ta[:,2]=c-wrm[en]
    hw=np.array([e['w']/2 for e in E])[en];lat=np.clip(la,-hw-1,hw+1);strg=np.where((ex<.02)&(np.abs(np.abs(la)-hw)<.25),1.,0.);sr=np.c_[strg,lat]
    G={};F=np.nonzero(lab==LI['field'])[0];fk=np.zeros(len(tr),int)
    if len(F):
        i,j=FT.query(shapely.points(cen[F]),predicate='within');fk[F[i]]=j+1
    def sel(*k): return tr[np.isin(lab,[LI[x] for x in k])]
    t=sel('asph')
    if len(t): add('l_asph',t,ta,sr)
    for ks,m,base in((('dw_asph',),'l_asph',(.98,.97,.95)),(('park',),'l_asph',(.93,.93,.92)),(('yard',),'l_asph',(1.,.99,.96)),(('pave',),'l_cobble',(.9,.9,.9)),(('court',),'l_court',(.90,.90,.90)),(('dw_pave',),'l_court',(.93,.90,.88)),(('walk','foot'),'l_slab',(.92,.92,.92)),(('ktop',),'l_kerb',(.95,.95,.94)),(('grav','dw_grav'),'l_track',(.95,.95,.95)),(('play',),'l_track',(1.,.97,.86)),(('water',),'l_water',(1,1,1)),(('forest',),'l_forest',(1,1,1))):
        t=sel(*ks)
        if len(t):
            c=one.copy();c[:,:3]=base;v=(h01(np.round(q[:,0]/9).astype(int)*731+np.round(q[:,1]/9).astype(int))-.5)*.05;c[:,:3]+=v[:,None];add(m,t,np.clip(c,0,1),edge)
    t=sel('track')
    if len(t): c=one.copy();c[:,:3]=.93;add('l_track',t,c,np.c_[np.full(n,2.),np.minimum(ex,60)]) # 2: a farm track, grass grows in the middle
    for k,g,sh in(('meadow',.56,1.),('lawn',.50,1.),('mown',.50,1.),('pitch',.52,1.),('scrub',.50,.80)):
        t=sel(k)
        if len(t): c=one.copy();c[:,:3]=g;c[:,3]=sh;add('l_grass',t,c,np.c_[np.minimum(ex,60),np.full(n,1. if k in('lawn','mown','pitch') else 0.)])
    for lo,hi,m in((0,.3,'l_soil'),(.3,.58,'l_stub'),(.58,2,'l_grass')): # the same crops as on the map
        idx=F[(h01(np.maximum(fk[F]-1,0))>=lo)&(h01(np.maximum(fk[F]-1,0))<hi)];t=tr[idx]
        if len(t): c=one.copy();c[:,:3]=.62 if m=='l_grass' else .96;add(m,t,c,np.c_[np.minimum(ex,60),np.zeros(n)])
    t=sel('kface')
    if len(t): A=P[t];w=nrm(np.cross(A[:,1]-A[:,0],A[:,2]-A[:,0]));c=np.ones((len(t)*3,4));c[:,:3]=.86;o.append(('l_kerb',pack(A.reshape(-1,3),np.repeat(w,3,0),np.zeros((len(t)*3,2)),np.zeros((len(t)*3,2)),c),np.arange(len(t)*3,dtype=np.uint32).reshape(-1,3)))
    return o
def prop():
    # street furniture by block; the scanned models also get the slope they stand on
    import surf
    D=pickle.load(open('roam/props.pkl','rb'));cells=json.load(open('roam/cells.json'));O={};bk=lambda x,z:(int((x-X0)//1024),int((z-Z0)//1024));g=lambda k:O.setdefault(k,dict(l=[],t=[],w=[],m=[]));ct=lambda k:(X0+k[0]*1024+512,Z0+k[1]*1024+512)
    for kind,seed,p,h in D['lines']:
        k=bk(*p.mean(0));c=ct(k);g(k)['l'].append([int(kind),int(seed)]+[int(round(v*50)) for (x,z),y in zip(p,h) for v in(x-c[0],y,z-c[1])])
    T=D['things'];P=np.array([t[1:3] for t in T]);H=surf.height(P)[0];hd=np.array([t[3] for t in T]);f=np.c_[np.sin(hd),np.cos(hd)];r=np.c_[f[:,1],-f[:,0]];hf=(surf.height(P+f*1.3)[0]-surf.height(P-f*1.3)[0])/2.6;hr=(surf.height(P+r*.75)[0]-surf.height(P-r*.75)[0])/1.5;nx=-(f[:,0]*hf+r[:,0]*hr);nz=-(f[:,1]*hf+r[:,1]*hr)
    for i,t in enumerate(T):
        k=bk(t[1],t[2]);c=ct(k);o=[int(t[0]),int(round((t[1]-c[0])*50)),int(round((t[2]-c[1])*50)),int(round(H[i]*50)),int(round(((t[3]+np.pi)%(2*np.pi)-np.pi)*1000))];ex=[int(v) if j==0 or t[0]!=3 else int(round(v*50)) for j,v in enumerate(t[4:])]
        if t[0] in(1,6,7,8,9,10,11,12): g(k)['m'].append(o+[ex[0] if ex else 0,int(np.clip(round(nx[i]*1000),-400,400)),int(np.clip(round(nz[i]*1000),-400,400))])
        else: g(k)['t'].append(o+ex)
    for w in D['wires']:
        h=surf.height(w)[0]
        for a in range(len(w)-1): k=bk(*w[a]);c=ct(k) if 0<=k[0]<14 and 0<=k[1]<12 else None; c and g(k)['w'].append([int(round(v*50)) for (x,z),y in zip(w[a:a+2],h[a:a+2]) for v in(x-c[0],y,z-c[1])])
    for v in O.values(): v['cells']=cells
    return O
def block(b):
    bx,bz=b;acc={};C=np.array([X0+(bx*2+1)*TS,0,Z0+(bz*2+1)*TS])
    for tx in(bx*2,bx*2+1):
        for tz in(bz*2,bz*2+1):
            if tx<NX and tz<NZ:
                L=groups(tx,tz);ys=[v['p'][:,1].mean() for _,v,_ in L];C[1]=C[1] if not ys else round(float(np.mean(ys)))
                for m,v,t in L: acc.setdefault(m,[]).append((v,t))
    for xs in(f'roam/x/{bx:02d}_{bz:02d}.pkl',f'roam/m/{bx:02d}_{bz:02d}.pkl',f'roam/s/{bx:02d}_{bz:02d}.pkl'):
      if os.path.exists(xs):
         for m,v,t in pickle.load(open(xs,'rb')): acc.setdefault(m,[]).append((v,t))
    if not acc: return b,0
    H=[];B=[];off=0
    for m,L in sorted(acc.items()):
        v=np.concatenate([a for a,_ in L]);k=np.cumsum([0]+[len(a) for a,_ in L]);t=np.concatenate([x+k[i] for i,(_,x) in enumerate(L)]);v=v.copy();v['p']-=C.astype(np.float32);v['p']=np.round(v['p']*128)/128;v['n'][:,:3]=np.round(v['n'][:,:3]/3.)*3;v['c']=(np.round(v['c']/5.)*5).astype(np.uint8);v['sd'][:,1]=np.round(v['sd'][:,1]/32.)*32;v['sd'][:,0]=np.round(v['sd'][:,0]/8.)*8 if m!='w_open' else v['sd'][:,0];raw=v.view(np.uint8).reshape(-1,32);u,ix,inv=np.unique(raw.view('V32').ravel(),return_index=True,return_inverse=True);v=v[ix];t=inv.ravel()[t].astype(np.uint32);t=t[(t[:,0]!=t[:,1])&(t[:,1]!=t[:,2])&(t[:,0]!=t[:,2])];H.append(dict(m=m,nv=len(v),ni=int(t.size),o=off));B+=[v.tobytes(),t.tobytes()];off+=len(v)*32+t.size*4
    open(f'roam/b/{bx:02d}_{bz:02d}.bin','wb').write(b''.join(B));rf=f'roam/rec/{bx:02d}_{bz:02d}.json';x=json.load(open(rf)) if os.path.exists(rf) else None;sg=_s[3].get((bx,bz),[]);o_=(X0+bx*1024+512,Z0+bz*1024+512);sw=[[int(round((v-(o_[j%2] if j<4 else 0))*50)) for j,v in enumerate(q)] for q in pickle.load(open('roam/struct.pkl','rb')).get((bx,bz),[])];sl=[[int(round((v-c)*50)) for p in q for v,c in zip(p,(X0+bx*1024+512,Z0+bz*1024+512))] for q in sg];json.dump(dict(c=[float(c) for c in C],g=H,x=x,s=sl,sw=sw,p=_s[4].get((bx,bz))),open(f'roam/b/{bx:02d}_{bz:02d}.hdr','w'));return b,off
if __name__=='__main__':
    os.makedirs('roam/b',exist_ok=True);t=time.time();A=[tuple(map(int,a.split(','))) for a in sys.argv[1:]] or [(x,z) for x in range(14) for z in range(12)]
    with Pool(4,init) as p: R=p.map(block,A,2)
    print('blocks',sum(1 for _,n in R if n),'raw MB',sum(n for _,n in R)>>20,round(time.time()-t),'s')
