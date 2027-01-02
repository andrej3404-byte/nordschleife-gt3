# evens out the surface directions of painted panels; edges sharper than about 30 degrees stay
import numpy as np,sys
from scipy.spatial import cKDTree
for n in sys.argv[1:]:
    V=np.fromfile(f'roam/fl/{n}.f32',np.float32).reshape(-1,3,12);V=V[np.linalg.norm(np.cross(V[:,1,:3]-V[:,0,:3],V[:,2,:3]-V[:,0,:3]),axis=1)>1e-9];V=np.nan_to_num(V,nan=0.);p=V[:,0,11]>.5;T=V[p];a,b,c=T[:,0,:3],T[:,1,:3],T[:,2,:3];g=np.cross(b-a,c-a);A=np.linalg.norm(g,axis=1);s=np.where((g*T[:,:,3:6].mean(1)).sum(1)<0,-1,1);g=g/(A[:,None]+1e-12)*s[:,None]
    # large faces count at several places
    W=[(1/3,1/3,1/3),(.8,.1,.1),(.1,.8,.1),(.1,.1,.8),(.45,.45,.1),(.1,.45,.45),(.45,.1,.45)];P=np.concatenate([a*u+b*v+c*w for u,v,w in W]);G=np.tile(g,(len(W),1));AR=np.tile(A,len(W))/len(W);K=np.unique(np.c_[np.round(P/.018),np.round(G*3)],axis=0,return_inverse=True)[1].ravel();m=K.max()+1;S=np.zeros(m);np.add.at(S,K,AR);AV=lambda X:np.stack([np.bincount(K,X[:,e]*AR,m)/np.maximum(S,1e-15) for e in range(3)],1);P,G,AR=AV(P),AV(G),S;G/=np.linalg.norm(G,axis=1)[:,None]+1e-12;k=cKDTree(P);X=T[:,:,:3].reshape(-1,3);N=np.repeat(g,3,0);R=.13
    u,iv=np.unique(np.c_[np.round(X*2000),np.round(N*6)],axis=0,return_index=True,return_inverse=True)[1:];iv=iv.ravel();M=np.zeros((len(u),3))
    d,q=k.query(X[u],k=110,distance_upper_bound=R,workers=3);q_=np.where(q<len(P),q,0);w=np.where(q<len(P),AR[q_]*np.maximum(0,1-(np.minimum(d,R)/R)**2),0);Nn=G[q_];n0=N[u].copy()
    for it,cs in((0,.80),(1,.86),(2,.90)): ww=w*np.clip(((Nn*n0[:,None]).sum(2)-cs)/(1-cs),0,1);m=(Nn*ww[...,None]).sum(1)+n0*1e-9;n0=m/np.linalg.norm(m,axis=1)[:,None]
    T[:,:,3:6]=n0[iv].reshape(-1,3,3);V[p]=T;assert np.isfinite(V).all();V.astype(np.float32).tofile(f'roam/fl/{n}.f32');print('smoothed',n,len(T))
