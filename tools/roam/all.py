import sys,time,pickle,traceback;sys.path.insert(0,'roam');from concurrent.futures import ProcessPoolExecutor as Ex,as_completed;import os
import numpy as np
def one(a,gs=.01):
    import surf
    try:
        r=surf.tile(*a,gs)
        if r is None: return a,0,0,None
        np.savez_compressed('roam/t/%02d_%02d.npz'%a,**{k:v for k,v in r.items() if k!='hole'});return a,len(r['q']),len(r['tr']),None
    except Exception as e: return a,0,0,traceback.format_exc()[-300:]
if __name__=='__main__':
    t=time.time();A=[(x,z) for x in range(27) for z in range(23)];v=n=0;bad=[]
    for f in os.listdir('roam/t'): os.remove('roam/t/'+f)
    done=set()
    for gs in(.01,.02,.03,.05): # a tile whose lines nearly touch brings the triangulator down: it is tried again on a slightly coarser grid
        todo=[q for q in A if q not in done]
        while todo:
            with Ex(4) as ex:
                F={ex.submit(one,q,gs):q for q in todo[:160]};
                for f in as_completed(F):
                    try: q,x,y,e=f.result()
                    except Exception: continue
                    if e: bad.append((q,gs,e));continue
                    done.add(q);v+=x;n+=y
            todo=[q for q in todo[160:] if q not in done]
        print(gs,'done',len(done),'of',len(A),round(time.time()-t),'s',flush=True)
        if len(done)==len(A): break
    print('verts',v,'tris',n,'failed',len(bad),bad[:4],round(time.time()-t),'s')
