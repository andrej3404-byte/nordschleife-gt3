# sixteen looks through a window: curtains, rooms, shops - all from scanned things, lit by Cycles
import bpy,sys,math,random,os,glob
from mathutils import Matrix,Vector
DL='/tmp/claude-0/s/004420241866/scratchpad/dl/zuujis-cc0_polyhaven-models-';B='/tmp/claude-0/s/004420241866/scratchpad/raw/';TX='/tmp/claude-0/s/004420241866/scratchpad/dl/zuujis-cc0_polyhaven-textures-';bpy.ops.wm.read_factory_settings(use_empty=True);S=bpy.context.scene;col=S.collection;random.seed(7);R=random.random
def mat(n,c,tex=None,scale=1,em=0):
    m=bpy.data.materials.new(n);m.use_nodes=True;b=m.node_tree.nodes['Principled BSDF'];b.inputs['Base Color'].default_value=(*c,1);b.inputs['Roughness'].default_value=.8
    if em: b.inputs['Emission Color'].default_value=(*c,1);b.inputs['Emission Strength'].default_value=em
    if tex: t=m.node_tree.nodes.new('ShaderNodeTexImage');t.image=bpy.data.images.load(tex);m.node_tree.links.new(t.outputs[0],b.inputs['Base Color'])
    return m
def box(x0,x1,y0,y1,z0,z1,m):
    v=[(x,y,z) for x in(x0,x1) for y in(y0,y1) for z in(z0,z1)];f=[(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(0,4,6,2),(1,3,7,5)];me=bpy.data.meshes.new('b');me.from_pydata(v,[],f);u=me.uv_layers.new()
    for i,l in enumerate(me.loops): c=v[l.vertex_index];u.data[i].uv=(c[0]+c[1],c[2]+c[1]*.3)
    me.materials.append(m);o=bpy.data.objects.new('b',me);col.objects.link(o);return o
lib={}
def load(p):
    if p not in lib:
        bef=set(bpy.data.objects);bpy.ops.import_scene.gltf(filepath=p);new=[o for o in bpy.data.objects if o not in bef];me=[o for o in new if o.type=='MESH'];bpy.context.view_layer.update();L=[(o.data,o.matrix_world.copy()) for o in me];pts=[w@v.co for d,w in L for v in d.vertices];lo=Vector([min(q[k] for q in pts) for k in range(3)]);hi=Vector([max(q[k] for q in pts) for k in range(3)])
        for o in new: bpy.data.objects.remove(o)
        lib[p]=(L,lo,hi)
    return lib[p]
def put(n,x,y,z,rot=0,s=1.,h=None,w=None):
    p=glob.glob(DL+f'*/{n}/1k/*.gltf')[0] if '/' not in n else n;L,lo,hi=load(p);c=(lo+hi)/2;k=s
    if h: k=h/(hi.z-lo.z)
    if w: k=w/(hi.x-lo.x)
    M=Matrix.Translation((x,y,z))@Matrix.Rotation(math.radians(rot),4,'Z')@Matrix.Scale(k,4)@Matrix.Translation((-c.x,-c.y,-lo.z))
    for d,w_ in L: o=bpy.data.objects.new('p',d);col.objects.link(o);o.matrix_world=M@w_
CUR=B+'bld/glb/window_curtains.glb';wall=[mat('w%d'%i,c) for i,c in enumerate(((.5,.47,.42),(.42,.44,.40),(.5,.40,.30),(.36,.38,.42)))];fl=mat('fl',(.20,.12,.07));dark=mat('dk',(.02,.02,.02));wh=mat('wh',(.7,.7,.68));red=mat('red',(.35,.04,.04));gr=mat('gr',(.05,.12,.06));bl=mat('bl',(.05,.08,.2));cream=mat('cr',(.62,.55,.40));lampm=mat('lm',(1.,.78,.5),em=9);bread=[mat('br%d'%i,c) for i,c in enumerate(((.42,.22,.08),(.50,.30,.13),(.34,.16,.06)))]
lace=mat('lace',(.78,.78,.76));clothes=[mat('cl%d'%i,c) for i,c in enumerate(((.5,.08,.08),(.08,.1,.25),(.6,.55,.45),(.1,.1,.1),(.35,.42,.2),(.55,.5,.1)))]
def room(k,W,D=2.6,H=2.5,light=14):
    box(-.1,W+.1,D,D+.05,0,H,wall[k%4]);box(-.05,0,0,D,0,H,wall[k%4]);box(W,W+.05,0,D,0,H,wall[k%4]);box(-.1,W+.1,0,D,-.05,0,fl);box(-.1,W+.1,0,D,H,H+.05,wh);l=bpy.data.lights.new('a','AREA');l.energy=light*W;l.size=W*.7;l.color=(1,.86,.68);o=bpy.data.objects.new('a',l);col.objects.link(o);o.location=(W/2,D*.55,H-.05)
def drape(x0,x1,z0,z1,m,n=9): # a hanging cloth in folds
    v=[];f=[]
    for i in range(n*6+1): a=x0+(x1-x0)*i/(n*6);y=.10+.035*math.sin(i*math.pi/3)+.01*R();v+=[(a,y,z0),(a,y*.8+.02,z1)]
    for i in range(n*6): f.append((2*i,2*i+2,2*i+3,2*i+1))
    me=bpy.data.meshes.new('d');me.from_pydata(v,[],f);me.materials.append(m)
    for q in me.polygons: q.use_smooth=True
    o=bpy.data.objects.new('d',me);col.objects.link(o)
def shelf(x0,x1,z0,rows,mats,d=1.9,hh=.38,wd=(.05,.16)):
    for r in range(rows):
        z=z0+r*hh;box(x0,x1,d,d+.35,z-.03,z,fl);x=x0+.03
        while x<x1-.1: w=wd[0]+(wd[1]-wd[0])*R();h=(.5+.42*R())*(hh-.05);box(x,x+w*.9,d+.03,d+.26,z,z+h,random.choice(mats));x+=w
W0=1.5
def c0(): room(0,W0);drape(0,W0,0,2.4,lace,14)
def c1(): room(1,W0);drape(0,.42,0,2.4,cream,5);drape(W0-.42,W0,0,2.4,cream,5);put('wooden_bookshelf_worn',.75,2.2,0,h=2.0);put('potted_plant_02',1.1,.45,.7,h=.5)
def c2(): room(2,W0);drape(0,W0,0,1.35,lace,14);box(0,W0,.1,.12,1.35,1.37,wh);put('potted_plant_04',.4,.16,.72,h=.4)
def c3(): room(3,W0,light=9);drape(0,.30,0,2.4,red,4);drape(W0-.30,W0,0,2.4,red,4);put('modern_arm_chair_01',.8,1.6,0,20,h=.95);put('drawer_cabinet',.8,2.3,0,h=1.2)
def c4(): room(0,W0,light=3);put('wooden_bookshelf_worn',.5,2.2,0,h=2.0)
def c5(): room(2,W0,light=16);put('round_wooden_table_01',.75,1.3,0,h=.76);put('painted_wooden_chair_01',.3,1.5,0,80,h=.95);put('painted_wooden_chair_01',1.25,1.4,0,-100,h=.95);put('potted_plant_01',.75,1.3,.76,h=.45);box(.70,.80,1.25,1.35,1.9,2.02,lampm);drape(0,.22,0,2.4,lace,3);drape(W0-.22,W0,0,2.4,lace,3)
def c6():
    room(1,W0,light=10)
    for k in range(12): a=k*W0/12+.02;o=box(a,a+.088,.10,.105,0,2.4,cream);
def c7(): room(3,W0);drape(0,W0/2-.06,0,2.4,gr,6);drape(W0/2+.06,W0,0,2.4,gr,6)
W1=3.0
def s0(): room(2,W1,light=34);put('CoffeeCart_01',2.35,1.5,0,-15,h=2.1);shelf(.1,1.7,.55,4,bread,2.0,.40,(.10,.22));box(.2,1.8,.55,1.0,0,.95,wh);[box(.3+.24*k,.47+.24*k,.6,.85,.96,1.02+.05*R(),bread[k%3]) for k in range(6)]
def s1(): room(1,W1,light=26);[ (put('round_wooden_table_01',x,y,0,h=.76),put('painted_wooden_chair_01',x-.42,y+.1,0,80,h=.95),put('painted_wooden_chair_01',x+.42,y,0,-95,h=.95),put('potted_plant_04',x,y,.76,h=.25)) for x,y in((.75,.9),(2.2,1.2))];box(1.4,1.5,1.0,1.1,1.95,2.05,lampm)
def s2(): room(0,W1,light=30);put('wooden_display_shelves_01',.8,1.9,0,h=2.0);shelf(1.5,2.9,.3,5,[red,bl,gr,cream,wh,dark],1.95,.40,(.03,.07));box(.9,2.2,.5,1.0,0,.7,fl);[box(1.+.2*k,1.13+.2*k,.55,.75,.71,.74+.12*R(),[red,bl,cream][k%3]) for k in range(6)]
def s3(): room(1,W1,light=30);[put(random.choice(['potted_plant_01','potted_plant_02','potted_plant_04']),.25+.42*k,.45+.5*R(),.05+.45*(k%2),h=.5+.5*R()) for k in range(7)];box(.1,2.9,.3,.9,0,.45,fl);[put('potted_plant_02',.5+.9*k,1.7,0,h=1.3) for k in range(3)]
def s4(): room(3,W1,light=32);[(box(.25+.24*k,.42+.24*k,1.5,1.62,.9+.05*R(),1.75,clothes[k%6])) for k in range(11)];box(.15,2.9,1.55,1.58,1.77,1.80,dark);[(box(a-.17,a+.17,.5,.68,.95,1.52,clothes[q]),box(a-.06,a+.06,.55,.66,1.55,1.78,wh),box(a-.02,a+.02,.58,.62,0,.95,dark),box(a-.14,a+.14,.52,.66,.35,.94,clothes[(q+1)%6])) for a,q in((.7,0),(1.5,2),(2.3,1))]
def s5(): room(0,W1,light=30);shelf(.1,2.9,.3,5,[wh,wh,cream,gr,red,bl],1.9,.40,(.06,.14));box(.6,2.4,.9,1.4,0,1.05,wh);box(1.3,1.6,1.1,1.3,1.05,1.35,dark)
def s6(): room(2,W1,light=5);put('steel_frame_shelves_01',.8,2.0,0,h=2.0);put('painted_wooden_bench',2.1,1.4,0,h=.85)
def s7(): room(3,W1,light=20);put('modern_arm_chair_01',.7,1.1,0,25,h=.95);put('modern_arm_chair_01',2.2,1.3,0,-25,h=.95);put('drawer_cabinet',1.5,2.3,0,h=1.1);put('potted_plant_01',2.75,2.0,0,h=1.4);box(1.2,1.8,2.5,2.55,1.3,1.9,cream)
S.render.engine='CYCLES';S.cycles.device='CPU';S.render.threads_mode='FIXED';S.render.threads=2;S.cycles.samples=40;S.cycles.max_bounces=3;S.cycles.use_denoising=False;S.view_settings.view_transform='Standard';S.render.resolution_x=S.render.resolution_y=256;S.render.image_settings.file_format='PNG'
w=bpy.data.worlds.new('w');S.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.75,.85,1,1);w.node_tree.nodes['Background'].inputs[1].default_value=.35
c=bpy.data.cameras.new('c');co=bpy.data.objects.new('c',c);col.objects.link(co);S.camera=co;c.type='ORTHO'
A=[c0,c1,c2,c3,c4,c5,c6,c7,s0,s1,s2,s3,s4,s5,s6,s7];a,b=map(int,sys.argv[-2:])
for n in range(a,b):
    for o in list(col.objects):
        if o is not co: bpy.data.objects.remove(o)
    A[n]();shop=n>7;W=W1 if shop else W0;H=2.5;z0=0 if shop else .72;z1=2.45 if shop else 2.3;h=z1-z0;co.location=(W/2,-6,(z0+z1)/2);co.rotation_euler=(math.pi/2,0,0);c.ortho_scale=W if W>h else h;S.render.resolution_x=256;S.render.resolution_y=256;S.render.pixel_aspect_x=1;c.ortho_scale=max(W,h)
    if W>=h: S.render.pixel_aspect_y=1;S.render.resolution_y=int(256*h/W)
    else: S.render.resolution_x=int(256*W/h)
    S.render.filepath=f'{os.getcwd()}/roam/room/{n:02d}.png';bpy.ops.render.render(write_still=True)
