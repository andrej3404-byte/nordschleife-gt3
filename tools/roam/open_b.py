import bpy,sys,math,random,os
from mathutils import Matrix,Vector
kind,out,seed=sys.argv[-3],sys.argv[-2],int(sys.argv[-1]);random.seed(seed);R=random.random
B='/tmp/claude-0/s/004420241866/scratchpad/raw/';bpy.ops.wm.read_factory_settings(use_empty=True);S=bpy.context.scene;col=S.collection
def img(p,cs='sRGB'): i=bpy.data.images.load(p);i.colorspace_settings.name=cs;return i
AOV=('tint','glass','gloss')
def mat(name,color=None,tex=None,scale=1,nor=None,rgh=None,rough=.8,tint=0,glass=0,gain=1,grey=False,uv=False,nk=1,trans=None):
    m=bpy.data.materials.new(name);m.use_nodes=True;n=m.node_tree;n.nodes.clear();N=n.nodes.new;K=n.links.new;o=N('ShaderNodeOutputMaterial');b=N('ShaderNodeBsdfDiffuse');K(b.outputs[0],o.inputs[0]);co=N('ShaderNodeTexCoord');mp=N('ShaderNodeMapping');mp.inputs['Scale'].default_value=(1/scale,1/scale,1/scale)
    if uv: src=co.outputs['UV']
    else:
        g=N('ShaderNodeNewGeometry');sx=N('ShaderNodeSeparateXYZ');K(g.outputs['Position'],sx.inputs[0]);cx=N('ShaderNodeCombineXYZ');K(sx.outputs[0],cx.inputs[0]);K(sx.outputs[2],cx.inputs[1]);K(cx.outputs[0],mp.inputs[0]);src=mp.outputs[0]
    def T(p,cs):
        t=N('ShaderNodeTexImage');t.image=img(p,cs);K(src,t.inputs[0]);return t.outputs[0]
    if tex:
        c=T(tex,'sRGB')
        if grey: h=N('ShaderNodeHueSaturation');h.inputs['Saturation'].default_value=grey if grey is not True else 0;K(c,h.inputs['Color']);c=h.outputs[0]
        x=N('ShaderNodeVectorMath');x.operation='SCALE';x.inputs['Scale'].default_value=gain;K(c,x.inputs[0]);K(x.outputs[0],b.inputs[0])
    else: b.inputs[0].default_value=(*color,1)
    if nor:
        nm=N('ShaderNodeNormalMap');nm.inputs['Strength'].default_value=nk
        if not uv: nm.space='TANGENT'
        K(T(nor,'Non-Color'),nm.inputs['Color']);K(nm.outputs[0],b.inputs['Normal'])
    for a,v in zip(AOV,(tint,glass,rough)):
        q=N('ShaderNodeOutputAOV');q.aov_name=a;q.inputs['Value'].default_value=v
        if a=='gloss' and rgh: K(T(rgh,'Non-Color'),q.inputs['Value'])
    return m
def quad(vs,m,uv=None):
    me=bpy.data.meshes.new('q');me.from_pydata(vs,[],[tuple(range(len(vs)))]);u=me.uv_layers.new();
    for i,l in enumerate(me.loops): v=vs[l.vertex_index];u.data[i].uv=(uv[l.vertex_index] if uv else (v[0],v[2]))
    me.materials.append(m);o=bpy.data.objects.new('q',me);col.objects.link(o);return o
def box(x0,x1,y0,y1,z0,z1,m):
    v=[(x,y,z) for x in(x0,x1) for y in(y0,y1) for z in(z0,z1)];f=[(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(0,4,6,2),(1,3,7,5)];me=bpy.data.meshes.new('b');me.from_pydata(v,[],f);u=me.uv_layers.new()
    for i,l in enumerate(me.loops): c=v[l.vertex_index];u.data[i].uv=(c[0]+c[1],c[2]+c[1])
    me.materials.append(m);me.update();o=bpy.data.objects.new('b',me);col.objects.link(o);return o
def wall(x0,x1,z0,z1,holes,m,rev,dep):
    xs=sorted({x0,x1,*[h[0] for h in holes],*[h[1] for h in holes]});zs=sorted({z0,z1,*[h[2] for h in holes],*[h[3] for h in holes]})
    for a,b in zip(xs,xs[1:]):
        for c,d in zip(zs,zs[1:]):
            if any(h[0]<=a and b<=h[1] and h[2]<=c and d<=h[3] for h in holes): continue
            quad([(a,0,c),(b,0,c),(b,0,d),(a,0,d)],m)
    for a,b,c,d in holes:
        quad([(a,0,c),(a,0,d),(a,dep,d),(a,dep,c)],rev);quad([(b,0,d),(b,0,c),(b,dep,c),(b,dep,d)],rev);quad([(a,0,d),(b,0,d),(b,dep,d),(a,dep,d)],rev);quad([(a,0,c),(a,dep,c),(b,dep,c),(b,0,c)],rev)
def glb(n):
    before=set(bpy.data.objects);bpy.ops.import_scene.gltf(filepath=B+f'bld/glb/{n}.glb');new=[o for o in bpy.data.objects if o not in before];me=[o for o in new if o.type=='MESH'];src=me[0];w=src.matrix_world.copy();d=src.data;d.transform(w)
    if n=='window_curtains': pass
    v=[x.co for x in d.vertices];lo=Vector([min(c[k] for c in v) for k in range(3)]);hi=Vector([max(c[k] for c in v) for k in range(3)])
    im=None
    for nd in d.materials[0].node_tree.nodes:
        if nd.type=='TEX_IMAGE' and nd.image and im is None and nd.image.colorspace_settings.name=='sRGB': im=nd.image
    p='/tmp/_%s.png'%n;im.save_render(p) if False else None
    im.filepath_raw=os.path.join(os.path.dirname(os.path.abspath(__file__)),n+'_c.png');im.file_format='PNG';im.save();f=im.filepath_raw
    for o in new: col.objects.unlink(o) if o.name in col.objects else None
    print('glb',n,[round(x,2) for x in lo],[round(x,2) for x in hi],im.size[:]);return d,lo,hi,f
PL='pbr/src/'
frame=mat('frame',(.80,.80,.78),rough=.35);alu=mat('alu',(.33,.34,.35),rough=.38);sill=mat('sill',tex=B+PL+'granite_tile_diff.jpg',scale=1.2,rough=.5,gain=.8);dark=mat('dark',(.035,.034,.036),rough=.05,glass=1);floorm=mat('fl',(.10,.085,.07),rough=.05,glass=1);roomw=mat('rw',(.16,.15,.14),rough=.05,glass=1)
sh=[glb('rollershutter_window_01'),glb('rollershutter_window_02')];cu=glb('window_curtains')
shm=[mat('sh%d'%i,tex=s[3],uv=True,rough=.55,gain=1.0) for i,s in enumerate(sh)];cum=[mat('cu%d'%i,tex=cu[3],uv=True,rough=.05,glass=1,gain=g) for i,g in enumerate((.62,.45,.30))]
def put(src,m,x0,x1,y,z0,z1,depth=None):
    d,lo,hi,_=src;me=d.copy();me.materials.clear();me.materials.append(m);sx=(x1-x0)/(hi[0]-lo[0]);sz=(z1-z0)/(hi[2]-lo[2]);sy=(depth/(hi[1]-lo[1])) if depth else 1
    me.transform(Matrix.Translation((x0,y,z0))@Matrix.Diagonal((sx,sy,sz,1))@Matrix.Translation((-lo[0],-lo[1],-lo[2])))
    for p in me.polygons: p.material_index=0
    o=bpy.data.objects.new('p',me);col.objects.link(o)
def room(a,b,c,d,y):
    D=2.6;quad([(a-.6,y+D,c-.9),(b+.6,y+D,c-.9),(b+.6,y+D,d+.4),(a-.6,y+D,d+.4)],roomw if R()<.5 else dark);quad([(a-.6,y,c-.9),(b+.6,y,c-.9),(b+.6,y+D,c-.9),(a-.6,y+D,c-.9)],floorm);quad([(a-.6,y,d+.4),(a-.6,y+D,d+.4),(b+.6,y+D,d+.4),(b+.6,y,d+.4)],roomw)
    if R()<.4: t=a+(b-a)*R()*.6;box(t,t+.7,y+1.2,y+1.8,c-.9,c+.1+.4*R(),floorm)
def window(a,b,c,d,fr,y,mull,t=.07,trans=None):
    for q in((a,a+t,c,d),(b-t,b,c,d),(a+t,b-t,c,c+t),(a+t,b-t,d-t,d)): box(q[0],q[1],y,y+.06,q[2],q[3],fr)
    for k in range(1,mull): x=a+(b-a)*k/mull;box(x-t*.75,x+t*.75,y-.004,y+.06,c+t,d-t,fr)
    if trans: box(a+t,b-t,y-.002,y+.06,c+(d-c)*trans-t*.4,c+(d-c)*trans+t*.4,fr)

DL='/tmp/claude-0/s/004420241866/scratchpad/dl/';WT=DL+'zuujis-cc0_polyhaven-textures-wood-2/';PK=WT+'old_planks_02/1k/old_planks_02_';MD=WT+'medieval_wood/1k/medieval_wood_'
Wd=Ht=4.
oak=mat('oak',tex=PK+'diff_1k.jpg',scale=.9,rough=.55,gain=.55);brown=mat('brown',tex=PK+'diff_1k.jpg',scale=1.4,rough=.5,gain=.8);wwood=mat('wwood',(.72,.71,.66),rough=.5);anth=mat('anth',(.045,.048,.052),rough=.4);white=mat('white',(.74,.74,.72),rough=.38);barn=mat('barn',tex=MD+'diff_1k.jpg',scale=2.2,nor=MD+'nor_gl_1k.jpg',rough=.85,gain=.9);iron=mat('iron',(.03,.03,.032),rough=.45);steel=mat('steel',(.55,.56,.57),rough=.3);frost=mat('frost',(.46,.49,.48),rough=.45);glas=mat('glas',(.05,.05,.05),rough=.05,glass=1);rub=mat('rub',(.02,.02,.022),rough=.8);gar=mat('gar',(.66,.66,.63),rough=.45);brass=mat('brass',(.35,.25,.09),rough=.3)
def bev(a,b,c,d,y,t,m,k=.012): # a frame member with soft edges
    v=[(a,y,c),(b,y,c),(b,y,d),(a,y,d),(a+k,y-t,c+k),(b-k,y-t,c+k),(b-k,y-t,d-k),(a+k,y-t,d-k)];me=bpy.data.meshes.new('b');me.from_pydata(v,[],[(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]);u=me.uv_layers.new()
    for i,l in enumerate(me.loops): q=v[l.vertex_index];u.data[i].uv=(q[0],q[2])
    me.materials.append(m);o=bpy.data.objects.new('b',me);col.objects.link(o)
def sash(a,b,c,d,m,t=.075,nx=1,nz=1,glass=None,dep=.05,bars=.022,hz=None): # one wing: frame, pane, bars
    quad([(a,.0,c),(b,.0,c),(b,.0,d),(a,.0,d)],glass or glas);bev(a,a+t,c,d,0,dep,m);bev(b-t,b,c,d,0,dep,m);bev(a+t-.01,b-t+.01,c,c+t,0,dep,m);bev(a+t-.01,b-t+.01,d-t,d,0,dep,m);rb=.008
    for q in((a+t-rb,a+t,c+t,d-t),(b-t,b-t+rb,c+t,d-t),(a+t,b-t,c+t-rb,c+t),(a+t,b-t,d-t,d-t+rb)): box(q[0],q[1],-dep*.35,-.001,q[2],q[3],rub)
    for k in range(1,nx): x=a+t+(b-a-2*t)*k/nx;bev(x-bars/2,x+bars/2,c+t,d-t,0,dep*.6,m,.005)
    for k in range(1,nz): z=c+t+(d-c-2*t)*k/nz;bev(a+t,b-t,z-bars/2,z+bars/2,0,dep*.6,m,.005)
def win(w,h,n,m,nx=1,nz=1,top=0,out=.055):
    bev(0,out,0,h,0,.03,m);bev(w-out,w,0,h,0,.03,m);bev(0,w,0,out,0,.03,m);bev(0,w,h-out,h,0,.03,m);z1=h-out
    if top: z1=h-top;bev(0,w,z1-.03,z1+.03,0,.045,m);sash(out,w-out,z1+.03,h-out,m,.055);z1-=.03
    W=(w-2*out)/n
    for k in range(n): sash(out+k*W,out+(k+1)*W,out,z1,m,nx=nx,nz=nz)
    if n==2: bev(w/2-.035,w/2+.035,out,z1,0,.062,m);box(w/2+.008,w/2+.03,-.085,-.05,h*.42,h*.42+.11,steel if m is not oak else brass)
def grip(x,z,m=steel): box(x-.02,x+.02,-.10,-.04,z,z+.14,m);box(x-.10,x+.02,-.10,-.085,z+.06,z+.085,m)
def t0(w,h): win(w,h,2,white)
def t1(w,h): win(w,h,1,white)
def t2(w,h): win(w,h,2,white);put(sh[0],shm[0],.0,w,-.14,h-.52,h,.07)
def t3(w,h): win(w,h,2,white);put(sh[1],shm[1],.0,w,-.14,.01,h,.07)
def t4(w,h): win(w,h,2,oak,1,3,.34)
def t5(w,h): win(w,h,2,wwood,2,3)
def t6(w,h): bev(0,w,0,h,0,.03,white);sash(.05,w-.05,.05,h-.05,white,.07,glass=frost)
def t7(w,h):
    bev(0,w,0,h,0,.02,white);quad([(.08,-.045,.02),(w-.08,-.045,.02),(w-.08,-.045,h-.08),(.08,-.045,h-.08)],white);bev(.08,w-.08,.02,h-.08,-.02,.03,white,.02);bev(.22,w-.22,.16,.72,-.045,.02,white,.03);quad([(.24,-.062,.9),(w-.24,-.062,.9),(w-.24,-.062,h-.26),(.24,-.062,h-.26)],glas)
    for q in((.20,.25,.86,h-.22),(w-.25,w-.2,.86,h-.22),(.2,w-.2,.86,.91),(.2,w-.2,h-.27,h-.22)): bev(*q,-.045,.03,white,.01)
    for k in(1,2): z=.9+(h-1.16)*k/3;bev(.24,w-.24,z-.014,z+.014,-.06,.012,white,.004)
    grip(w-.13,1.0)
def t8(w,h):
    bev(0,w,0,h,0,.03,oak);bev(.07,w-.07,.02,h-.07,-.02,.03,oak,.01)
    for z0,z1 in((.14,.62),(.72,1.18)):
        for a,b in((.16,w/2-.04),(w/2+.04,w-.16)): bev(a,b,z0,z1,-.05,.028,oak,.045)
    for a,b in((.16,w/2-.04),(w/2+.04,w-.16)): quad([(a,-.055,1.34),(b,-.055,1.34),(b,-.055,h-.22),(a,-.055,h-.22)],glas);bev(a-.03,a,1.3,h-.18,-.05,.03,oak,.008);bev(b,b+.03,1.3,h-.18,-.05,.03,oak,.008);bev(a,b,1.3,1.34,-.05,.03,oak,.008);bev(a,b,h-.22,h-.18,-.05,.03,oak,.008);box((a+b)/2-.008,(a+b)/2+.008,-.07,-.05,1.34,h-.22,iron);box(a,b,-.07,-.05,1.6,1.616,iron)
    grip(w-.12,1.0,brass);box(w/2-.16,w/2+.16,-.075,-.05,1.22,1.27,brass)
def t9(w,h):
    s=w*.72;bev(0,w,0,h,0,.03,anth);bev(.05,s,.02,h-.05,-.02,.03,anth,.006);quad([(s+.06,-.02,.12),(w-.07,-.02,.12),(w-.07,-.02,h-.12),(s+.06,-.02,h-.12)],glas)
    for k in range(4): z=.42+k*.42;quad([(.2,-.056,z),(s-.3,-.056,z),(s-.3,-.056,z+.10),(.2,-.056,z+.10)],frost);box(.2,s-.3,-.06,-.05,z-.008,z,steel)
    box(s-.14,s-.105,-.12,-.085,.55,1.75,steel);box(s-.14,s-.105,-.10,-.04,.62,.66,steel);box(s-.14,s-.105,-.10,-.04,1.64,1.68,steel)
def t10(w,h):
    n=4;H=h/n
    for k in range(n):
        bev(.0,w,k*H+.006,(k+1)*H-.006,0,.03,gar,.01)
        for q in range(1,4): z=k*H+H*q/4;box(.02,w-.02,-.034,-.028,z-.008,z+.008,mat('gr%d%d'%(k,q),(.52,.52,.5),rough=.5))
    box(w/2-.09,w/2+.09,-.06,-.03,.62,.67,iron)
def t11(w,h):
    bev(0,w,0,h,0,.03,brown);n=17
    for k in range(n): a=.06+(w-.12)*k/n;bev(a+.003,a+(w-.12)/n-.003,.05,h-.06,-.02,.03,brown,.008)
    box(w/2-.07,w/2+.07,-.08,-.05,.95,1.0,iron)
def t12(w,h):
    quad([(0,-.0,0),(w,0,0),(w,0,h),(0,0,h)],glas);f=anth;bev(0,w,0,.16,0,.06,f);bev(0,w,h-.10,h,0,.06,f);bev(0,.07,0,h,0,.06,f);bev(w-.07,w,0,h,0,.06,f);d=w*.70;bev(d-.04,d+.04,.0,h,0,.065,f);bev(.05,w-.05,2.1/2.6*h-.04,2.1/2.6*h+.04,0,.06,f);bev(d*.5-.03,d*.5+.03,.1,2.1/2.6*h,0,.06,f);bev(d+.05,d+.14,.02,2.1/2.6*h,-.01,.06,f);bev(w-.16,w-.07,.02,2.1/2.6*h,-.01,.06,f);bev(d+.05,w-.07,.02,.2,-.01,.06,f);box(d+.15,d+.18,-.13,-.10,.75,1.45,steel)
def t13(w,h): win(w,h,2,white)
def t14(w,h):
    for a,b in((.0,w/2-.01),(w/2+.01,w)):
        quad([(a,0,0),(b,0,0),(b,0,h),(a,0,h)],barn)
        for z in(.25,h/2-.08,h-.4): bev(a+.04,b-.04,z,z+.17,0,.035,barn)
        L=b-a-.2;v=[(a+.1,-.03,.42),(a+.28,-.03,.42),(b-.1,-.03,h/2-.08),(b-.28,-.03,h/2-.08)];quad(v,oak);v=[(a+.1,-.03,h/2+.09),(a+.28,-.03,h/2+.09),(b-.1,-.03,h-.4),(b-.28,-.03,h-.4)];quad(v,oak);box(a+.0,a+.5,-.045,-.03,h-.34,h-.28,iron) if a<.1 else box(b-.5,b,-.045,-.03,h-.34,h-.28,iron)
    box(w/2-.2,w/2+.2,-.06,-.03,1.2/3.2*h,1.28/3.2*h,iron)
def t15(w,h):
    n=26
    for k in range(n): bev(0,w,k*h/n+.004,(k+1)*h/n-.002,0,.02,steel,.012)
    bev(0,.10,0,h,0,.05,anth);bev(w-.10,w,0,h,0,.05,anth);box(.1,w-.1,-.03,-.0,0,.09,rub)
DIM=[(1.35,1.35),(.95,1.35),(1.35,1.35),(1.35,1.35),(1.1,1.5),(1.05,1.35),(.62,.62),(1.1,2.15),(1.1,2.15),(1.5,2.2),(2.5,2.15),(2.5,2.15),(3.4,2.6),(1.7,2.2),(3.2,3.2),(4.,4.)]
for n,(w,h) in enumerate(DIM):
    bef=set(bpy.data.objects);globals()['t%d'%n](w,h);M=Matrix.Translation((n%4,0,3-n//4))@Matrix.Diagonal((1/w,1,1/h,1))
    for o in set(bpy.data.objects)-bef: o.matrix_world=M@o.matrix_world
c=bpy.data.cameras.new('c');c.type='ORTHO';c.ortho_scale=4.;co=bpy.data.objects.new('c',c);col.objects.link(co);S.camera=co;co.location=(2,-10,2);co.rotation_euler=(math.pi/2,0,0);S.render.resolution_x=S.render.resolution_y=2048
w=bpy.data.worlds.new('w');S.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(1,1,1,1)
S.render.engine='CYCLES';S.cycles.device='CPU';S.render.threads_mode='FIXED';S.render.threads=3;S.view_settings.view_transform='Raw';S.cycles.use_denoising=False;V=S.view_layers[0]
for a in AOV: q=V.aovs.add();q.name=a;q.type='VALUE'
V.use_pass_diffuse_color=True;V.use_pass_normal=True
S.render.image_settings.media_type='MULTI_LAYER_IMAGE';S.render.image_settings.file_format='OPEN_EXR_MULTILAYER';S.render.image_settings.color_depth='16'
S.cycles.samples=24;S.cycles.max_bounces=0;S.render.filepath=out+'_d.exr';os.environ.get('ONLYAO') or bpy.ops.render.render(write_still=True)
wh=mat('white',(.75,.75,.75));V.material_override=wh;S.cycles.samples=40;S.cycles.max_bounces=1;S.render.resolution_x=S.render.resolution_y=1024;S.render.filepath=out+'_o.exr';bpy.ops.render.render(write_still=True);print('done',kind)
