# road markings as the German rules lay them out: centre line, edge lines, give-way lines, zebra crossings, parking bays
import warnings;warnings.filterwarnings('ignore')
import numpy as np,pickle,shapely,sys,os,time;sys.path.insert(0,'roam');import surf;from geo import *;from pk import pack;from shapely.geometry import LineString,Point;from shapely import STRtree
t0=time.time();E,Z=surf.E,surf.Z;TH=pickle.load(open('roam/things.pkl','rb'));Q=[];park=[]
def strip(c,nrm,o,w): # a painted strip: points of the road's middle, their normals, offset and width
    a=c+nrm*(o-w/2);b=c+nrm*(o+w/2);Q.extend(np.stack([a[:-1],b[:-1],b[1:],a[1:]],1))
def rs(l,a,b,st=3.5):
    n=max(1,int(np.ceil((b-a)/st)));d=np.linspace(a,b,n+1);p=shapely.get_coordinates(shapely.line_interpolate_point(l,d));q=shapely.get_coordinates(shapely.line_interpolate_point(l,np.minimum(d+.5,l.length)))-shapely.get_coordinates(shapely.line_interpolate_point(l,np.maximum(d-.5,0)));q/=np.linalg.norm(q,axis=1)[:,None]+1e-9;return p,np.c_[-q[:,1],q[:,0]]
N={}
for i,e in enumerate(E):
    if e.get('drop'): continue
    for v,k in((e['a'],0),(e['b'],1)): N.setdefault(v,[]).append((i,k))
def ends(i): # how far from each end other roads reach in
    o=[]
    for v in(E[i]['a'],E[i]['b']):
        L=[E[j] for j,_ in N[v] if j!=i and E[j]['rk']>=2];o.append(max([e['w']/2+4.5 for e in L],default=0) if len(L)>1 else 0. if len(L)==1 else 2.)
    return o
g7=0
for i,e in enumerate(E):
    if e.get('drop') or e['rk']<3 or e['w']<5.4 or e['sf'] in('paving_stones','gravel'): continue
    l=LineString(e['xy']);a0,b0=ends(i);a,b=a0,l.length-b0
    if b-a<4: continue
    town=e['town']>.5;w=e['w'];one=e['ow']
    if not one and (not town or e['rk']>=4):
        on,gap=(3.,6.) if town else (4.,8.);ph=a
        while ph<b:
            z=min(ph+on,b);p,n=rs(l,ph,z);c=0
            m=np.clip(np.array([ph-25,ph,ph+25]),0,l.length);q=shapely.get_coordinates(shapely.line_interpolate_point(l,m));u,v=q[1]-q[0],q[2]-q[1];bend=abs(u[0]*v[1]-u[1]*v[0])/(np.linalg.norm(u)*np.linalg.norm(v)+1e-6)
            if bend>.34 and not town: # tight bends have an unbroken line
                z=min(ph+on+gap,b);p,n=rs(l,ph,z)
            strip(p,n,0,.12);ph+=on+gap
    if not town and w>=5.8 or e['rk']==5 and not town:
        p,n=rs(l,a,b,6.)
        for s in(-1,1): strip(p,n,s*(w/2-.22),.12)
# give way where a smaller road meets a bigger one
for v,L in N.items():
    if len(L)<3: continue
    top=max(E[j]['rk'] for j,_ in L);wide=max(E[j]['w'] for j,_ in L if E[j]['rk']==top)
    for j,k in L:
        e=E[j]
        if e['rk']>=top or top<3 or e['rk']<2: continue
        l=LineString(e['xy']);d=wide/2+1.3
        if l.length<d+4: continue
        p,n=rs(l,d if k==0 else l.length-d-.5,d+.5 if k==0 else l.length-d,1.);s=(1 if k==0 else -1)
        for o in np.arange(.3,e['w']/2-.1,.75): c=p+n*0;strip(c,n,(-s)*(o+.25) if False else s*-(o+.25),.5)
X=[g for k,g,_ in TH['inf'] if k=='crossing' and g.geom_type=='Point'];ST=STRtree([LineString(e['xy']) for e in E]);nz=0
for x in X:
    j=ST.query_nearest(x,max_distance=8)
    j=[q for q in j if E[q]['rk']>=2 and not E[q].get('drop')]
    if not len(j): continue
    e=E[j[0]];l=LineString(e['xy']);d=l.project(x);nz+=1
    if d<3 or d>l.length-3: continue
    p,n=rs(l,d-1.6,d+1.6,1.6)
    for o in np.arange(-e['w']/2+.4,e['w']/2-.3,1.): strip(p,n,o+.25,.5)
# bays beside the lanes of car parks; some of them are taken
pk=shapely.get_parts(Z['park']);PT=STRtree(pk);rng=np.random.default_rng(4);rest=shapely.union_all([Z['asph']]);shapely.prepare(rest);bt=STRtree([b['poly'] for b in pickle.load(open('roam/bld.pkl','rb'))]);hole=Z['hole']
for e in E:
    if e.get('drop') or e['sub']!='parking_aisle': continue
    l=LineString(e['xy'])
    for s in(-1,1):
        for d in np.arange(3,l.length-3,2.5):
            p,n=rs(l,d,min(d+.5,l.length),1.);c=p[0];m=n[0]*s;o=e['w']/2;mid=c+m*(o+2.6)
            if not len(PT.query(Point(mid),predicate='intersects')) or rest.contains(Point(mid)) or len(bt.query(Point(mid).buffer(1.6),predicate='intersects')): continue
            t=np.array([-m[1],m[0]])
            for k in(-1.25,1.25): a=c+m*o+t*k;b=c+m*(o+5)+t*k;f=t*.05;Q.append(np.array([a-f,a+f,b+f,b-f]))
            if rng.random()<.46: park.append((*(c+m*(o+2.45+rng.uniform(-.15,.2))),float(np.arctan2(m[0],m[1])+(np.pi if rng.random()<.7 else 0)),0))
# what years of use leave in a road: manhole covers, drains at the kerb, repaired patches and tarred seams
X2=[];rn=np.random.default_rng(12)
def put(m,pts,tone,tri=None): X2.append((m,np.array(pts,float),tone,tri))
for i,e in enumerate(E):
    if e.get('drop') or e['rk']<2 or e['sf'] in('paving_stones','gravel'): continue
    l=LineString(e['xy']);w=e['w'];town=e['town']>.5
    if l.length<8: continue
    if town:
        for d in np.arange(6+rn.random()*20,l.length-3,38.):
            p,n=rs(l,d,min(d+.4,l.length),1.);c=p[0]+n[0]*(rn.choice([-1,1])*rn.uniform(.5,1.1) if w>4.5 else 0);a=np.arange(20)/20*2*np.pi;ring=lambda r:np.c_[c[0]+np.cos(a)*r,c[1]+np.sin(a)*r];put('l_tar',ring(.42),.9,0);put('l_iron',ring(.385),1.,.005);put('l_tar',ring(.265),.6,.010);put('l_iron',ring(.25),.8,.015)
        for d in np.arange(10+rn.random()*12,l.length-3,27.):
            for sd in(-1,1):
                if rn.random()<.25: continue
                p,n=rs(l,d,min(d+.5,l.length),1.);t=np.array([n[0][1],-n[0][0]]);c=p[0]+n[0]*sd*(w/2-.21);f=lambda x0,x1,y0,y1:[c+t*x0+n[0]*y0,c+t*x1+n[0]*y0,c+t*x1+n[0]*y1,c+t*x0+n[0]*y1];put('l_iron',f(-.27,.27,-.17,.17),.95);[put('l_tar',f(x-.014,x+.014,-.125,.125),.35) for x in np.arange(-.21,.22,.07)]
    d=rn.random()*30
    while d<l.length-6:
        if rn.random()<(.42 if town else .22):
            L=min(rn.choice([1.4,2.2,4.5,9.]),l.length-d-2);p,n=rs(l,d,d+L,2.5);sd=rn.choice([-1,1]);o0=rn.uniform(.1,w/2-1.1);o1=min(w/2-.1,o0+rn.uniform(.7,1.9));tn=rn.uniform(.60,.92);a=p+n*sd*o0;b=p+n*sd*o1
            for k in range(len(p)-1): put('l_patch',[a[k],b[k],b[k+1],a[k+1]],tn)
            e_=.016;sm=lambda u,v,q:[put('l_tar',[u[k]-q[k]*e_,u[k]+q[k]*e_,u[k+1]+q[k+1]*e_,u[k+1]-q[k+1]*e_],.9) for k in range(len(u)-1)];sm(a,b,n);sm(b,a,n)
            for k in(0,-1): t=np.array([n[k][1],-n[k][0]])*e_;put('l_tar',[a[k]-t,b[k]-t,b[k]+t,a[k]+t],.9)
        elif rn.random()<.5: # a crack once filled with tar, wandering along
            L=min(rn.uniform(4,16),l.length-d-2);m=max(3,int(L/1.1));p,n=rs(l,d,d+L,L/m);o=rn.uniform(-w/2+.6,w/2-.6)+np.cumsum(rn.normal(0,.10,len(p)));u=p+n*np.clip(o,-w/2+.3,w/2-.3)[:,None];g=rn.uniform(.012,.028,len(p))[:,None]
            for k in range(len(u)-1): put('l_tar',[u[k]-n[k]*g[k],u[k]+n[k]*g[k],u[k+1]+n[k+1]*g[k+1],u[k+1]-n[k+1]*g[k+1]],.85)
        d+=rn.uniform(14,46)
print('marks of use',len(X2))
Q=np.array(Q);c=Q.mean(1);ok=(shapely.distance(shapely.points(c),hole)>.3);Q=Q[ok];print('painted pieces',len(Q),'zebras',nz,'parked in car parks',len(park),round(time.time()-t0),'s')
P=Q.reshape(-1,2);h=np.concatenate([surf.height(x)[0] for x in np.array_split(P,30)]);os.makedirs('roam/m',exist_ok=True);V=np.c_[P[:,0],h+.014,P[:,1]].reshape(-1,4,3);nn=np.cross(V[:,1]-V[:,0],V[:,3]-V[:,0]);nn/=np.linalg.norm(nn,axis=1)[:,None]+1e-12;nn*=np.sign(nn[:,1:2]);c=V.mean(1);b=((c[:,0]-X0)//1024).astype(int)*100+((c[:,2]-Z0)//1024).astype(int);rt=np.random.default_rng(1).uniform(.80,1.,len(V))
flip=np.cross(V[:,1]-V[:,0],V[:,2]-V[:,0])[:,1]<0
for k in np.unique(b):
    i=np.nonzero(b==k)[0];n=len(i);tr=np.where(flip[i][:,None,None],[[[0,2,1],[0,3,2]]],[[[0,1,2],[0,2,3]]])+np.arange(n)[:,None,None]*4;col=np.ones((n*4,4));col[:,:3]=np.repeat(rt[i],4)[:,None]
    pickle.dump([('l_line',pack(V[i].reshape(-1,3),np.repeat(nn[i],4,0),np.zeros((n*4,2)),np.zeros((n*4,2)),col),tr.reshape(-1,3).astype(np.uint32))],open('roam/m/%02d_%02d.pkl'%(k//100,k%100),'wb'))
from collections import defaultdict
N2=np.cumsum([0]+[len(x[1]) for x in X2]);P2=np.concatenate([x[1] for x in X2]);h2=np.concatenate([surf.height(x)[0] for x in np.array_split(P2,30)]);G=defaultdict(lambda:defaultdict(list))
for i,(m,p,tn,_) in enumerate(X2): c=p.mean(0);G[int((c[0]-X0)//1024),int((c[1]-Z0)//1024)][m].append(i)
lift=dict(l_patch=.006,l_tar=.010,l_iron=.012)
for key,M in G.items():
    f='roam/m/%02d_%02d.pkl'%key;old=pickle.load(open(f,'rb')) if os.path.exists(f) else []
    for m,I_ in M.items():
        V,T_,C_=[],[],[];o=0
        for i in I_:
            a,b=N2[i],N2[i+1];n=b-a;v=np.c_[P2[a:b,0],h2[a:b]+lift[m]+(X2[i][3] or 0)+(.002 if m=='l_tar' and n==4 and X2[i][2]<.5 else 0),P2[a:b,1]];cr=np.cross(v[1]-v[0],v[2]-v[0])[1];t=np.c_[np.zeros(n-2,int),np.arange(1,n-1),np.arange(2,n)];t=t if cr>0 else t[:,[0,2,1]];V.append(v);T_.append(t+o);c=np.ones((n,4));c[:,:3]=X2[i][2];C_.append(c);o+=n
        V=np.concatenate(V);old.append((m,pack(V,np.tile([0,1,0],(len(V),1)),np.zeros((len(V),2)),np.zeros((len(V),2)),np.concatenate(C_)),np.concatenate(T_).astype(np.uint32)))
    pickle.dump(old,open(f,'wb'))
pickle.dump(park,open('roam/parked.pkl','wb'));print('done',round(time.time()-t0),'s')
