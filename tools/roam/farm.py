# the whole landscape as a light mesh of 32 m squares per tile, with a skirt so that no gap ever shows
import warnings;warnings.filterwarnings('ignore')
import numpy as np,sys,json,base64,time;sys.path.insert(0,'roam');import surf;from geo import *;from pk import VT,pack,nrm
n=17;st=TS/16;gx=X0+np.arange(NX*16+1)*st;gz=Z0+np.arange(NZ*16+1)*st;X,Z=np.meshgrid(gx,gz);p=np.c_[X.ravel(),Z.ravel()];H=np.concatenate([surf.height(q)[0] for q in np.array_split(p,40)]).reshape(X.shape)
dx=np.gradient(H,st,axis=1);dz=np.gradient(H,st,axis=0);N=nrm(np.dstack([-dx,np.ones_like(H),-dz]));np.save('roam/farH.npy',H.astype(np.float32));V=[];I=[];K=[];vo=0
idx=np.arange(n*n).reshape(n,n);tri=np.concatenate([np.c_[idx[:-1,:-1].ravel(),idx[1:,:-1].ravel(),idx[:-1,1:].ravel()],np.c_[idx[:-1,1:].ravel(),idx[1:,:-1].ravel(),idx[1:,1:].ravel()]])
rim=np.concatenate([idx[0,:],idx[1:,-1],idx[-1,:-1][::-1],idx[1:-1,0][::-1]]);m=len(rim);sk=n*n+np.arange(m);a,b=rim,np.roll(rim,-1);c,d=sk,np.roll(sk,-1);skirt=np.concatenate([np.c_[a,b,c],np.c_[b,d,c]])
full=np.concatenate([tri,skirt])
for tx in range(NX):
    for tz in range(NZ):
        s=np.s_[tz*16:tz*16+17,tx*16:tx*16+17];P=np.c_[X[s].ravel(),H[s].ravel(),Z[s].ravel()];Q=P[rim].copy();Q[:,1]-=5;q=np.concatenate([P,Q]);nn=np.concatenate([N[s].reshape(-1,3),N[s].reshape(-1,3)[rim]]);q=np.round(q*16)/16;V.append(pack(q,np.round(nn*42)/42,np.zeros((len(q),2)),np.zeros((len(q),2)),np.ones((len(q),4))));I.append(full+vo);vo+=len(q);r=(q.min(0)+q.max(0))/2;K.append([tx,tz,*np.round(r*10).astype(int).tolist(),int(np.linalg.norm(q-r,axis=1).max()*10)+2,len(full)])
np.concatenate(V).tofile('roam/far.v');np.concatenate(I).astype(np.uint32).tofile('roam/far.i');json.dump(K,open('roam/far.k','w'));print(vo,'verts',sum(len(i) for i in I),'tris')
