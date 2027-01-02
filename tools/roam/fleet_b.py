import bpy,sys,glob,json,math,random
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
R='/tmp/claude-0/s/004420241866/scratchpad/';PH=R+'dl/zuujis-cc0_polyhaven-models-';G=(.010,.012,.013,.03,0,0);TY=(.016,.016,.017,.85,0,0);LA=(.62,.64,.66,.06,.35,0);TL=(.26,.010,.010,.10,0,0);AM=(.42,.13,.015,.12,0,0);PA=(1,1,1,.22,0,1);BK=(.014,.014,.015,.45,0,0);AL=(.44,.45,.47,.24,1,0);CH=(.60,.61,.63,.10,1,0);PL=(.60,.60,.57,.4,0,0)
CARS=dict(hatch=dict(len=4.56,m={'Material.001':PA,'Material.002':G,'glass':None,'black_rubber':BK,'Material.003':TL,'Material.006':TL,'Material.008':LA,'tyre_belt':TY,'tyre_side':TY,'Material.004':AL,'Material.012':AL,'Material.007':AL,'exhaust_color':CH,'Material.009':PL,'Material':(.05,.05,.052,.35,.6,0)}),
 mustang=dict(f='coupe',len=4.63,m={'Paint':PA,'Glass':G,'GlassBlue':G,'GlassHeadlight':LA,'GlassYellow':LA,'Emissive01':LA,'Glass_TailLight':TL,'TailLightInside':TL,'TailLightInsideDark':TL,'Material.002':TL,'Material.001':TL,'EmissiveRed':TL,'Interior':None,'Wheel':AL,'Chrome':CH,'ChromeFlat':CH,'Mirror':CH,'Mesh':BK,'BlackPolished':BK,'Material.005':BK,'Material.004':BK,'SideWall':TY,'Tread':TY,'Rubber':TY,'NumberPlate':PL,'BrakeDisc':AL,'BrakeCaliber':AL,'BrakeDiscInner':BK}),
 saloon=dict(f='ev',len=4.65,m={'Material.018':PA,'Material.038':BK,'Material.001':TY,'Material.005':AL,'Material.020':G,'Material.002':TY,'Material.067':TL,'Material.057':TL,'Material.068':LA,'material_0':LA,'Material.061':LA,'Material.072':PL}),
 carrera=dict(f='gt3',len=4.49,m={'paint':PA,'window':G,'glass':G,'lights':LA,'rubber':TY,'plastic':BK,'full_black':BK,'silver':AL,'Material.001':(.45,.19,.01,.35,0,0),'license':PL,'logo':BK,'tex_shiny':'T'}),
 gt=dict(f='amggt3',len=4.55,m={'Material.001':PA,'Material':G,'Material.023':TY,'Material.014':TL,'Material.034':TL,'Material.012':TL,'Material.005':BK,'Material.032':BK,'Material.033':BK,'Material.015':LA,'Material.011':LA,'Material.019':LA}))
PR=dict(lamp=glob.glob(PH+'lighting/street_lamp_01/1k/*.gltf')[0],bench=glob.glob(PH+'furniture/painted_wooden_bench/1k/*.gltf')[0],picnic=glob.glob(PH+'furniture/wooden_picnic_table/1k/*.gltf')[0],plant=glob.glob(PH+'nature-5/potted_plant_01/1k/*.gltf')[0],palm=glob.glob(PH+'nature-5/potted_plant_02/1k/*.gltf')[0],yucca=glob.glob(PH+'nature-5/potted_plant_04/1k/*.gltf')[0],table=glob.glob(PH+'furniture/outdoor_table_chair_set_01/1k/*.gltf')[0])
for name in sys.argv[sys.argv.index('--')+1:]:
    car=CARS.get(name);f=R+f"work/cars2/{car.get('f',name)}.glb" if car else PR[name];bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=f);bpy.context.view_layer.update();V=[];lin=lambda c:[x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in c]
    for o in bpy.data.objects:
        if o.type!='MESH': continue
        d=o.data;d.calc_loop_triangles();W=o.matrix_world;N3=W.to_3x3().inverted().transposed();uv=d.uv_layers.active;tx=[]
        for m in d.materials:
            n=m.name.split('.0')[0] if False else m.name;v=car['m'].get(n,car['m'].get(n[:-4] if n[-4:-3]=='.' and n[:-4] in car['m'] else n,'F')) if car else 'T';b=(.5,.5,.5);mt=ro=.5;im=None
            for nd in m.node_tree.nodes:
                if nd.type=='BSDF_PRINCIPLED':
                    s=nd.inputs['Base Color'];b=tuple(s.default_value)[:3];mt=nd.inputs['Metallic'].default_value;ro=nd.inputs['Roughness'].default_value;q=s.links[0].from_node if s.links else None
                    while q is not None and q.type!='TEX_IMAGE': q=next((i.links[0].from_node for i in q.inputs if i.links),None)
                    if q is not None and q.image: i=q.image;im=np.array(i.pixels[:],np.float32).reshape(i.size[1],i.size[0],-1)
            if v=='F': v=(*[min(.7,max(.012,x)) for x in b],max(.08,ro),mt,0)
            tx.append((v,im,mt,ro))
        for t in d.loop_triangles:
            v,im,mt,ro=tx[t.material_index]
            if v is None: continue
            if name=='saloon' and o.name.startswith('wheel') and v==PA: v=(.30,.31,.33,.22,1,0)
            for li,nn in zip(t.loops,t.split_normals):
                p=W@d.vertices[d.loops[li].vertex_index].co;q=(N3@Vector(nn)).normalized()
                if v=='T':
                    c=(.3,.3,.3)
                    if im is not None and uv: u=uv.data[li].uv;c=lin(im[int((u[1]%1)*im.shape[0])%im.shape[0],int((u[0]%1)*im.shape[1])%im.shape[1]][:3])
                    w=(*c,.40 if car else .5 if name=='lamp' else .72,.6 if car else .0,0)
                else: w=v
                V.append((p.x,p.y,p.z,q.x,q.y,q.z,*w))
    V=np.array(V,np.float32);P=V[:,:3].reshape(-1,3,3);n0=len(P)
    if car: # what no line of sight from outside can reach is not needed
        bv=BVHTree.FromPolygons([tuple(map(float,p)) for p in P.reshape(-1,3)],[(3*i,3*i+1,3*i+2) for i in range(len(P))]);rg=np.random.default_rng(1);D=rg.normal(size=(40,3));D/=np.linalg.norm(D,axis=1)[:,None];D=D[D[:,2]>-.35][:22];c=P.mean(1);fn=np.cross(P[:,1]-P[:,0],P[:,2]-P[:,0]);fn/=np.linalg.norm(fn,axis=1)[:,None]+1e-12;see=np.zeros(len(P),bool)
        # every face is turned to the side it can be seen from; sheets seen from both sides get a face on each
        front=np.zeros(len(P),int);back=np.zeros(len(P),int);dots=D@fn.T
        for i in range(len(P)):
            for j in range(len(D)):
                k=dots[j,i]
                if abs(k)<.05 or (front[i]>3 if k>0 else back[i]>3): continue
                if bv.ray_cast(Vector(c[i]+fn[i]*(.0015 if k>0 else -.0015)),Vector(D[j]),9.)[0] is None:
                    if k>0: front[i]+=1
                    else: back[i]+=1
                if front[i]>3 and back[i]>3: break
        T=V.reshape(-1,3,12);out=[]
        for side,hit in((1,(front>0)&((front>=back)|(front>3))),(-1,(back>0)&((back>front)|(back>3)))):
            t=T[hit].copy();g=(fn[hit]*side)[:,None]
            if side<0: t=t[:,[0,2,1]]
            n=t[:,:,3:6];d=(n*g).sum(2,keepdims=True);n=np.where(d<0,-n,n);n=np.where(np.abs(d)<.45,g,n);t[:,:,3:6]=n;out.append(t)
        print('turned',name,int((front>0).sum()),int(out[1].shape[0]));T=np.concatenate(out)
        V=T.reshape(-1,12)
    lo,hi=V[:,:3].min(0),V[:,:3].max(0);s=car['len']/(hi[0]-lo[0]) if car else 1.;p=(V[:,:3]-[(lo[0]+hi[0])/2,(lo[1]+hi[1])/2,lo[2]])*s;q=V[:,3:6]
    if car: V[:,:3]=np.c_[p[:,1],p[:,2],p[:,0]];V[:,3:6]=np.c_[q[:,1],q[:,2],q[:,0]] # nose to +z, left to +x
    else: V[:,:3]=np.c_[p[:,0],p[:,2],-p[:,1]];V[:,3:6]=np.c_[q[:,0],q[:,2],-q[:,1]]
    V.tofile(f'roam/fl/{name}.f32');print('FLEET',name,n0,'->',len(V)//3,'tris',(hi-lo).round(2)*s)
