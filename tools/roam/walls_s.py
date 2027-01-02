from scipy.interpolate import LinearNDInterpolator
from scipy.spatial import cKDTree,ConvexHull
gp=np.fromfile('bldg/gp.raw',np.float32).reshape(-1,3).astype(float);trk=np.array(json.load(open('trk.json')))[:,1:4];kt=cKDTree(trk[:,[0,2]])
Lx=LinearNDInterpolator(gp[:,[0,2]],gp[:,1]);ctr=(BL+BH)/2;close=np.full(n,1e9);bid=np.unique(g);close[bid]=kt.query(ctr[bid][:,[0,2]])[0]-span[bid]/2
def clip(P,a,c,sign):
    # the part of a polygon (rows: point, then anything carried along) where sign*(a.x-c)>=0
    o=[];d=sign*(P[:,:len(a)]@a-c)
    for i in range(len(P)):
        j=(i+1)%len(P)
        if d[i]>=0: o.append(P[i])
        if (d[i]>=0)!=(d[j]>=0): o.append(P[i]+(P[j]-P[i])*(d[i]/(d[i]-d[j])))
    return np.array(o) if len(o)>2 else None
def emit(Q,nn,k,tone,base,tx,f):
    for i in range(1,len(Q)-1):
        t=np.array([Q[0],Q[i],Q[i+1]])
        if np.linalg.norm(np.cross(t[1]-t[0],t[2]-t[0]))>2e-3: NT.append((t,nn,np.array([f(x@tx,x[1]) for x in t]),k,tone,base));stat[k]+=1
key=defaultdict(list);q_=np.round(fn*24).astype(int);off=np.round((p[:,0]*fn).sum(1)*4).astype(int)
for t in np.where(wall)[0]: key[(g[t],q_[t,0],q_[t,2],off[t])].append(t)
FR={}
for (b,*_),T in key.items():
    z=p[np.array(T)];l=np.hypot(np.ptp(z[...,0]),np.ptp(z[...,2]))
    if l>FR.get(b,(0,))[0]: FR[b]=(l,T[0])
GY={};gab=0
for (b,*_),T in key.items():
    T=np.array(T);nn=(fn[T]*ar[T,None]).sum(0);nn[1]=0;nn/=np.linalg.norm(nn);tx=np.array([nn[2],0,-nn[0]]);u=p[T]@tx;y=p[T][...,1];u0,u1=u.min(),u.max();w=u1-u0;y0,y1=y.min(),y.max();hgt=y1-y0;r=np.random.default_rng(int(b)*131+int(abs(u0)*7)%997);tone=np.median(C[I[T]].reshape(-1,4),0)
    pw=p[T].reshape(-1,3)[np.argmin(np.abs(u.ravel()-u0))]*[1,0,1];s_=np.linspace(0,1,7);gr=Lx(pw[0]+tx[0]*w*s_+nn[0]*.4,pw[2]+tx[2]*w*s_+nn[2]*.4);gr=gr[~np.isnan(gr)];dip=float(gr.min()) if len(gr) else -1e9;gy=float(np.median(gr)) if len(gr) else BL[b,1];gy=float(np.clip(gy,BL[b,1],max(BL[b,1],eav[b]-2.3)));GY.setdefault(b,[]).append(gy)
    comm=(foot[b]>900 and hh[b]>7.5) or hh[b]>19;ind=not comm and foot[b]>420
    sty=STY.get(int(b));comm,ind=(comm,ind) if not sty else (sty=='comm',sty=='hall')
    e=max(eav[b],gy+2.3)
    if w<1.7 or hgt<1.9 or y1<gy+1.6: k=3
    elif comm: k=1
    elif ind: k=6
    else: k=0 if w>=2.4 and sty!='church' else 3
    if sty=='church' and w>5 and hgt>5: TALL.append((pw,tx,nn,w,gy,min(e,y1)))
    wy=min(e,max(y1,gy+1))  # up to where the storeys go on this wall
    if k==1:
        fl=max(1,round((e-gy)/3.8));bay=max(1,round(w/4.0));ru=r.integers(0,4);uv[T,:,0]=((u-u0)/w*bay+ru)/4;uv[T,:,1]=1-((y-gy)/(e-gy)*fl)/4;kind[T]=1;stat[1]+=len(T);continue
    plain=lambda a,c:(a/3,-c/3);tin=lambda a,c:(a/4,-c/4)
    if k==3: uv[T,:,0]=u/3;uv[T,:,1]=-y/3;kind[T]=3 if not ind else 2;stat[3]+=len(T);continue
    bay=max(1,round(w/(3.0 if k==0 else 4.0)));ru=int(r.integers(0,4));poly=[p[t] for t in T];kind[T]=-1
    if len(T)>1:
        try:
            pts=np.c_[u.ravel(),y.ravel()];hu=ConvexHull(np.round(pts,3))
            if abs(hu.volume-ar[T].sum()/2)<.015*hu.volume: poly=[p[T].reshape(-1,3)[hu.vertices]]
        except Exception: pass
    if k==0:
        fl=max(1,round((wy-gy)/2.75));top=gy+fl*((wy-gy)/fl);fr=FR[b][1]==T[0];ru=ru if fr and bay>=4 else int(r.integers(0,2));body=lambda a,c:(((a-u0)/w*bay+ru)/4,1-((c-gy)/(wy-gy)*fl+(0 if fr else 1))/4);b2=lambda a,c:(((a-u0)/w*bay+ru)/4,1-((c-gy)/(wy-gy)*fl+1)/4);cut=u0+4*w/bay
        # a window or two in the gable, if there is a whole storey's room for it
        gh=y1-wy;gw=None
        if gh>2.5 and w>5.5:
            a=max(T,key=lambda t:hi[t,1]);ax=p[a][np.argmax(p[a][:,1])]@tx;half=1.5
            if w*(1-2.35/gh)>3.1: gw=(ax-half,ax+half,wy+.05,wy+2.8);gab+=1;gc=int(r.integers(0,4))
        for Q in poly:
            lowp=clip(Q,np.array([0,1,0]),gy,-1) if dip<gy-.06 else None
            if lowp is not None: emit(lowp,nn,3,tone,gy,tx,plain)
            mid=clip(Q,np.array([0,1,0]),gy,1);
            if mid is None: continue
            up=clip(mid,np.array([0,1,0]),wy,1);mid=clip(mid,np.array([0,1,0]),wy,-1)
            if mid is not None:
                if fr and bay>4:
                    a=clip(mid,tx,cut,-1);c=clip(mid,tx,cut,1)
                    if a is not None: emit(a,nn,0,tone,gy,tx,body)
                    if c is not None: emit(c,nn,0,tone,gy,tx,b2)
                else: emit(mid,nn,0,tone,gy,tx,body)
            if up is None: continue
            if gw:
                a,c,d,f=gw;rest=up
                for ax_,cv,sg in((tx,a,-1),(tx,c,1),(np.array([0,1,0]),d,-1),(np.array([0,1,0]),f,1)):
                    if rest is None: break
                    o=clip(rest,ax_,cv,sg)
                    if o is not None: emit(o,nn,3,tone,gy,tx,plain)
                    rest=clip(rest,ax_,cv,-sg)
                if rest is not None: emit(rest,nn,0,tone,gy,tx,lambda s1,c1:((gc+(s1-a)/(c-a))/4,1-(2+(c1-d)/(f-d))/4))
            else: emit(up,nn,3,tone,gy,tx,plain)
    else:
        long_=w>9;row=int(r.choice([0,1]) if long_ and r.random()<.75 else r.choice([2,3]))
        if y1-gy<3.9: row=3
        for Q in poly:
            a=clip(Q,np.array([0,1,0]),gy,-1) if dip<gy-.06 else None
            if a is not None: emit(a,nn,3,tone,gy,tx,plain)
            Q=clip(Q,np.array([0,1,0]),gy,1)
            if Q is None: continue
            a=clip(Q,np.array([0,1,0]),gy+4,-1);c=clip(Q,np.array([0,1,0]),gy+4,1)
            if a is not None: emit(a,nn,6,tone,gy,tx,lambda s1,c1:(((s1-u0)/w*bay+ru)/4,1-(row+min(.999,max(.001,(c1-gy)/4)))/4))
            if c is not None: emit(c,nn,2,tone,gy,tx,tin)
print('gable windows',gab,'| buried ground floors before:',sum(1 for b,v in GY.items() if np.median(v)>BL[b,1]+.8),'of',len(GY))
GY={b:float(np.median(v)) for b,v in GY.items()}
