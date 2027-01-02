# bridges that carry the circuit over public roads, a road bridge, and the castle
import warnings;warnings.filterwarnings('ignore')
import numpy as np,pickle,shapely,sys,os;sys.path.insert(0,'roam');import surf;from geo import *;from pk import pack,nrm;from shapely.geometry import LineString,Point,Polygon
L=surf.L_;ln,circ,H=surf.ln,surf.circ,lambda p:surf.height(np.atleast_2d(np.asarray(p,float)))[0];N=len(ln);Q=[];SEG={};rng=np.random.default_rng(8)
def quad(m,p,tone=(.9,.9,.88),n=None,uv=None,hg=None):
    p=np.array(p,float);nn=np.cross(p[1]-p[0],p[2]-p[0]);l=np.linalg.norm(nn)
    if l<1e-6: nn=np.cross(p[2]-p[0],p[3]-p[0]);l=np.linalg.norm(nn)
    if l<1e-6: return
    nn/=l
    if n is not None and nn@np.array(n)<0: p=p[::-1];nn=-nn;uv=None if uv is None else uv[::-1];hg=None if hg is None else hg[::-1]
    Q.append((m,p,nn,tone,uv,hg))
def seg(pts,top=900.):
    for a,b in zip(pts,pts[1:]): k=(int((a[0]-X0)//1024),int((a[1]-Z0)//1024));SEG.setdefault(k,[]).append((float(a[0]),float(a[1]),float(b[0]),float(b[1]),float(top)))
def lap(s,d): s=s%N;i=int(s);f=s-i;j=(i+1)%N;c=ln[i]*(1-f)+ln[j]*f;t=c[3:5]/np.hypot(*c[3:5]);return c[0]-t[1]*d,c[2]+t[0]*d
ch=lambda s,d:float(circ(np.array([int(round(s))%N]),np.array([float(d)]))[0])
ROADS=shapely.union_all([LineString(e['xy']).buffer(e['w']/2+.9) for e in L['E'] if not e.get('drop') and any(LineString(e['xy']).distance(Point(*lap((a+b)/2,0)))<45 for a,b,_ in L['br'])])
for a,b,_ in L['br']:
    b=a+((b-a)%N);wl,wr=L['dm'][a%N,0],L['dm'][a%N,1];a_,b_=a-.0,b+.0
    for s in(a_,b_): # the walls the bridge rests on, running out into the bank on both sides
        ds=np.arange(-24,24.1,2.);P=np.array([lap(s,d) for d in ds]);top=np.array([ch(s,d) for d in ds]);bot=H(P)-1.0;inn=np.sign((a_+b_)/2-s);t=np.array([ln[int(s)%N,3],ln[int(s)%N,4]])*inn;top=np.where((ds<-wl)|(ds>wr),top+.12,top-.2);segm=[]
        for i in range(len(ds)-1):
            if max(top[i]-bot[i],top[i+1]-bot[i+1])<1.8: continue
            if ROADS.distance(LineString([P[i],P[i+1]]))<1e-6: # never across a road
                if len(segm)>1: seg(segm,float(top.min())-.4)
                segm=[];continue
            if not segm: segm=[P[i]]
            A,B=P[i],P[i+1];o=t*.02;quad('p_conc',[(A[0]+o[0],bot[i],A[1]+o[1]),(B[0]+o[0],bot[i+1],B[1]+o[1]),(B[0]+o[0],top[i+1],B[1]+o[1]),(A[0]+o[0],top[i],A[1]+o[1])],(.80,.79,.76),(t[0],0,t[1]))
            if (ds[i]<-wl-.1 or ds[i]>=wr-.1): # a coping on the wing walls
                e=-t*.45
                quad('p_conc',[(A[0]+o[0],top[i],A[1]+o[1]),(B[0]+o[0],top[i+1],B[1]+o[1]),(B[0]+e[0],top[i+1],B[1]+e[1]),(A[0]+e[0],top[i],A[1]+e[1])],(.92,.91,.88),(0,1,0))
            segm.append(B)
        if len(segm)>1: seg(segm,float(top.min())-.4)
    ss=np.linspace(a_,b_,7)
    for s0,s1 in zip(ss,ss[1:]):
        for sg,w in((-1,wl),(1,wr)): # edge beams, and the ceiling of the bridge
            A,B=lap(s0,sg*w),lap(s1,sg*w);h0,h1=ch(s0,sg*w),ch(s1,sg*w);n=np.array([-ln[int(s0)%N,4],ln[int(s0)%N,3]])*sg;quad('p_conc',[(A[0],h0-1.0,A[1]),(B[0],h1-1.0,B[1]),(B[0],h1+.34,B[1]),(A[0],h0+.34,A[1])],(.84,.83,.80),(n[0],0,n[1]));C,D=lap(s0,sg*(w-.35)),lap(s1,sg*(w-.35));quad('p_conc',[(A[0],h0+.34,A[1]),(B[0],h1+.34,B[1]),(D[0],h1+.34,D[1]),(C[0],h0+.34,C[1])],(.92,.91,.88),(0,1,0));quad('p_conc',[(C[0],h0-.1,C[1]),(D[0],h1-.1,D[1]),(D[0],h1+.34,D[1]),(C[0],h0+.34,C[1])],(.84,.83,.80),(-n[0],0,-n[1]))
        for d0,d1 in((-wl,-wl/2),(-wl/2,0),(0,wr/2),(wr/2,wr)): p=[(s0,d0),(s1,d0),(s1,d1),(s0,d1)];lo=min(ch(s,-wl) for s in(s0,s1)),min(ch(s,wr) for s in(s0,s1));quad('p_conc',[(*(lambda q:(q[0],ch(s,-wl)*(wr-d)/(wl+wr)+ch(s,wr)*(d+wl)/(wl+wr)-1.0,q[1]))(lap(s,d)),) for s,d in p],(.62,.61,.59),(0,-1,0))
# the road bridge
for q in L['deck']:
    e=L['E'][q['e']];l=q['line'];full=LineString(e['xy']);w=e['w'];n=max(2,int(l.length/3)+1);P=np.array([l.interpolate(k/(n-1),normalized=True).coords[0] for k in range(n)]);dd=np.array([full.project(Point(p)) for p in P]);h=np.interp(dd,e['st'],e['h']);t=np.gradient(P,axis=0);t/=np.linalg.norm(t,axis=1)[:,None];nr=np.c_[-t[:,1],t[:,0]];lo=H(P);print('road bridge: room underneath %.1f m'%(h-lo).max())
    at=lambda i,o,y:(P[i,0]+nr[i,0]*o,h[i]+y,P[i,1]+nr[i,1]*o)
    for i in range(n-1):
        quad('l_deck',[at(i,-w/2,0),at(i+1,-w/2,0),at(i+1,w/2,0),at(i,w/2,0)],(.82,.82,.83),(0,1,0))
        for s in(-1,1):
            a_=w/2+.0;b_=w/2+.95;N3=(nr[i,0]*s,0,nr[i,1]*s);M3=(-nr[i,0]*s,0,-nr[i,1]*s);quad('p_conc',[at(i,s*a_,0),at(i+1,s*a_,0),at(i+1,s*a_,.18),at(i,s*a_,.18)],(.9,.9,.87),M3);quad('p_conc',[at(i,s*a_,.18),at(i+1,s*a_,.18),at(i+1,s*b_,.18),at(i,s*b_,.18)],(.92,.91,.88),(0,1,0));quad('p_conc',[at(i,s*b_,-.95),at(i+1,s*b_,-.95),at(i+1,s*b_,.18),at(i,s*b_,.18)],(.85,.84,.81),N3)
            for y0,y1 in((.95,1.05),(.55,.60)): quad('p_steel',[at(i,s*(b_-.15),y0),at(i+1,s*(b_-.15),y0),at(i+1,s*(b_-.15),y1),at(i,s*(b_-.15),y1)],(.7,.71,.72),M3);quad('p_steel',[at(i,s*(b_-.15),y0),at(i+1,s*(b_-.15),y0),at(i+1,s*(b_-.15),y1),at(i,s*(b_-.15),y1)],(.7,.71,.72),N3)
            p=P[i]+nr[i]*s*(b_-.15);f=t[i]*.04;quad('p_steel',[(p[0]-f[0],h[i]+.1,p[1]-f[1]),(p[0]+f[0],h[i]+.1,p[1]+f[1]),(p[0]+f[0],h[i]+1.05,p[1]+f[1]),(p[0]-f[0],h[i]+1.05,p[1]-f[1])],(.7,.71,.72),M3)
        quad('p_conc',[at(i,-w/2-.95,-.95),at(i+1,-w/2-.95,-.95),at(i+1,w/2+.95,-.95),at(i,w/2+.95,-.95)],(.62,.61,.59),(0,-1,0))
    for i,s in((0,1),(n-1,-1)): # abutments
        o=np.arange(-w/2-3.5,w/2+3.6,1.5);B=np.array([P[i]+nr[i]*x for x in o]);g=H(B)-1.;T=np.where(np.abs(o)<w/2+1,h[i]-.05,h[i]-.05-(np.abs(o)-w/2-1)*.7)
        for k in range(len(o)-1): quad('p_conc',[(B[k,0],g[k],B[k,1]),(B[k+1,0],g[k+1],B[k+1,1]),(B[k+1,0],T[k+1],B[k+1,1]),(B[k,0],T[k],B[k,1])],(.80,.79,.76),(t[i,0]*s,0,t[i,1]*s))
# --- the Nuerburg: ring wall, towers and the round keep, on the real outline
TH=pickle.load(open('roam/things.pkl','rb'));cw=next(g for k,g,r in TH['inf'] if k=='city_wall' and g.area>2000);df=[g for k,g,r in TH['inf'] if k=='defensive' and g.distance(cw)<40]
def wall(ring,h0,var,th,seed,m='w_stone',cren=True):
    r=np.array(ring.segmentize(2.2).coords);r=r[:-1] if np.allclose(r[0],r[-1]) else r;n=len(r);c=ring.centroid;g=H(r);z=np.cumsum(rng.normal(0,.5,n));z-=np.linspace(0,z[-1],n);hh=h0+np.clip(z,-1,1)*var;t=np.roll(r,-1,0)-np.roll(r,1,0);t/=np.linalg.norm(t,axis=1)[:,None]+1e-9;nr=np.c_[t[:,1],-t[:,0]];nr*=np.sign((nr*(r-[c.x,c.y])).sum())or 1;u=np.r_[0,np.cumsum(np.hypot(*np.diff(np.r_[r,r[:1]],axis=0).T))];i2=r-nr*th
    base=float(np.median(g))
    for i in range(n):
        j=(i+1)%n;top0=max(g[i],g[j])+ (hh[i]+hh[j])/2+(.85 if cren and i%2==0 and rng.random()<.8 else 0);top1=top0;bo=(g[i]-1.5,g[j]-1.5);to=(.93,.91,.87) if m=='w_stone' else (.8,.8,.8)
        for o,k in((r,1),(i2,-1)): quad(m,[(o[i,0],bo[0],o[i,1]),(o[j,0],bo[1],o[j,1]),(o[j,0],top1,o[j,1]),(o[i,0],top0,o[i,1])],to,(nr[i,0]*k,0,nr[i,1]*k),[(u[i],0),(u[i+1],0),(u[i+1],top1-bo[1]),(u[i],top0-bo[0])],[0,0,4,4])
        quad(m,[(r[i,0],top0,r[i,1]),(r[j,0],top1,r[j,1]),(i2[j,0],top1,i2[j,1]),(i2[i,0],top0,i2[i,1])],to,(0,1,0),[(u[i],0),(u[i+1],0),(u[i+1],th),(u[i],th)],[3]*4);d=r[j]-r[i];d/=np.linalg.norm(d)+1e-9
        for e,k in((i,-1),(j,1)): quad(m,[(r[e,0],top0-2.6,r[e,1]),(i2[e,0],top0-2.6,i2[e,1]),(i2[e,0],top0,i2[e,1]),(r[e,0],top0,r[e,1])],to,(d[0]*k,0,d[1]*k),[(0,0),(th,0),(th,2.6),(0,2.6)],[3]*4)
    seg(list(r)+[r[0]])
def tower(x,z,rad,h,cap=False):
    n=28;a=np.arange(n+1)/n*2*np.pi;gr=float(H([(x,z)])[0]);b=gr-2.5;C=np.c_[x+np.cos(a)*rad,z+np.sin(a)*rad]
    for i in range(n):
        for y0,y1 in((b,gr+h*.5),(gr+h*.5,gr+h)): nn=(np.cos((a[i]+a[i+1])/2),0,np.sin((a[i]+a[i+1])/2));quad('w_stone',[(C[i,0],y0,C[i,1]),(C[i+1,0],y0,C[i+1,1]),(C[i+1,0],y1,C[i+1,1]),(C[i,0],y1,C[i,1])],(.95,.93,.89),nn,[(a[i]*rad,y0-b),(a[i+1]*rad,y0-b),(a[i+1]*rad,y1-b),(a[i]*rad,y1-b)],[y0-b,y0-b,y1-b,y1-b])
        if i%2==0: # battlements
            k=1-.55/rad;I0,I1=[(x+(c[0]-x)*k,z+(c[1]-z)*k) for c in(C[i],C[i+1])];y0,y1=gr+h,gr+h+1.;quad('w_stone',[(*C[i][:1],y0,C[i][1]),(C[i+1][0],y0,C[i+1][1]),(C[i+1][0],y1,C[i+1][1]),(C[i][0],y1,C[i][1])],(.95,.93,.89),nn,[(0,0),(1,0),(1,1),(0,1)],[3]*4);quad('w_stone',[(I0[0],y0,I0[1]),(I1[0],y0,I1[1]),(I1[0],y1,I1[1]),(I0[0],y1,I0[1])],(.9,.88,.84),(-nn[0],0,-nn[2]),[(0,0),(1,0),(1,1),(0,1)],[3]*4);quad('w_stone',[(C[i][0],y1,C[i][1]),(C[i+1][0],y1,C[i+1][1]),(I1[0],y1,I1[1]),(I0[0],y1,I0[1])],(.95,.93,.89),(0,1,0),[(0,0),(1,0),(1,.5),(0,.5)],[3]*4)
            for A_,B_,e in((C[i],I0,-1),(C[i+1],I1,1)): d=C[i+1]-C[i];d=d/np.linalg.norm(d)*e;quad('w_stone',[(A_[0],y0,A_[1]),(B_[0],y0,B_[1]),(B_[0],y1,B_[1]),(A_[0],y1,A_[1])],(.9,.88,.84),(d[0],0,d[1]),[(0,0),(.5,0),(.5,1),(0,1)],[3]*4)
        quad('w_stone',[(x,gr+h-.05,z),(C[i,0],gr+h-.05,C[i,1]),(C[i+1,0],gr+h-.05,C[i+1,1]),(x,gr+h-.05,z)],(.85,.84,.8),(0,1,0),[(x,z),tuple(C[i]),tuple(C[i+1]),(x,z)],[3]*4)
    for k,(an,y) in enumerate(((.6,.30),(2.4,.52),(4.1,.40),(5.3,.66),(1.5,.80),(3.3,.84))): # slits
        r=rad+.012;c=np.array([x+np.cos(an)*r,z+np.sin(an)*r]);t=np.array([-np.sin(an),np.cos(an)])*.16;yy=gr+h*y;quad('w_trim',[(c[0]-t[0],yy,c[1]-t[1]),(c[0]+t[0],yy,c[1]+t[1]),(c[0]+t[0],yy+1.3,c[1]+t[1]),(c[0]-t[0],yy+1.3,c[1]-t[1])],(.10,.10,.10),(np.cos(an),0,np.sin(an)))
    seg([tuple(c) for c in C])
c=cw.centroid;wall(Polygon(cw.exterior).buffer(0).exterior,5.2,1.3,1.7,3);tower(c.x+4,c.y-2,5.1,21.5)
for g in df: tower(g.centroid.x,g.centroid.y,float(np.clip(np.sqrt(g.area/np.pi),1.7,3.4)),float(8+4*rng.random()))
inner=[Polygon([(c.x-14,c.y-15),(c.x+17,c.y-17),(c.x+19,c.y+12),(c.x-12,c.y+14)])];wall(inner[0].exterior,6.5,1.6,1.3,5)
os.makedirs('roam/s',exist_ok=True);B={}
for q in Q: m=q[1].mean(0);B.setdefault((int((m[0]-X0)//1024),int((m[2]-Z0)//1024)),{}).setdefault(q[0],[]).append(q)
for f in os.listdir('roam/s'): os.remove('roam/s/'+f)
for k,M in B.items():
    o=[]
    for m,L_ in M.items():
        n=len(L_);P=np.concatenate([q[1] for q in L_]);nn=np.repeat([q[2] for q in L_],4,0);c_=np.ones((n*4,4));c_[:,:3]=np.repeat([q[3] for q in L_],4,0);uv=np.concatenate([np.zeros((4,2)) if q[4] is None else np.array(q[4],float) for q in L_]);sd=np.concatenate([np.full((4,2),9.) if q[5] is None else np.c_[np.array(q[5],float)+1.5,np.full(4,9.)] for q in L_]);o.append((m,pack(P,nn,uv,sd,c_),(np.array([[0,1,2],[0,2,3]])[None]+np.arange(n)[:,None,None]*4).reshape(-1,3).astype(np.uint32)))
    pickle.dump(o,open('roam/s/%02d_%02d.pkl'%k,'wb'))
pickle.dump(SEG,open('roam/struct.pkl','wb'));print('pieces',len(Q),'blocks',len(B),'walls',sum(map(len,SEG.values())))
