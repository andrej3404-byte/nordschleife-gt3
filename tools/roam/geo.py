import numpy as np,numba as nb
GX0,GZ0,GR,GW,GH=-7160.,-6340.,2.,7040,6010
X0,Z0,TS,NX,NZ=-7050.,-6230.,512.,27,23
@nb.njit(cache=True)
def raster(P,T,V,M,x0,z0,r):
    H,W=M.shape
    for a,b,c in T:
        ax,az,bx,bz,cx,cz=(P[a,0]-x0)/r,(P[a,1]-z0)/r,(P[b,0]-x0)/r,(P[b,1]-z0)/r,(P[c,0]-x0)/r,(P[c,1]-z0)/r
        d=(bx-ax)*(cz-az)-(cx-ax)*(bz-az)
        if abs(d)<1e-9: continue
        for j in range(max(0,int(np.ceil(min(az,bz,cz)-1e-4))),min(H-1,int(np.floor(max(az,bz,cz)+1e-4)))+1):
            for i in range(max(0,int(np.ceil(min(ax,bx,cx)-1e-4))),min(W-1,int(np.floor(max(ax,bx,cx)+1e-4)))+1):
                u=((i-ax)*(cz-az)-(cx-ax)*(j-az))/d;v=((bx-ax)*(j-az)-(i-ax)*(bz-az))/d
                if u>=-1e-4 and v>=-1e-4 and u+v<=1.0002: M[j,i]=V[a]+(V[b]-V[a])*u+(V[c]-V[a])*v
@nb.njit(cache=True,parallel=True)
def bil(M,x,z,x0,z0,r):
    o=np.empty(len(x));H,W=M.shape
    for k in nb.prange(len(x)):
        u=min(max((x[k]-x0)/r,0),W-1.001);v=min(max((z[k]-z0)/r,0),H-1.001);i=int(u);j=int(v);f=u-i;g=v-j
        o[k]=(M[j,i]*(1-f)+M[j,i+1]*f)*(1-g)+(M[j+1,i]*(1-f)+M[j+1,i+1]*f)*g
    return o
_G=None
def G(x,z):
    global _G
    if _G is None: _G=np.load('roam/G.npy')
    x=np.asarray(x,float);s=x.shape;return bil(_G,x.ravel(),np.asarray(z,float).ravel(),GX0,GZ0,GR).reshape(s)
