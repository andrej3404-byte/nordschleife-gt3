import numpy as np,os,sys,OpenEXR,scipy.ndimage as nd
from PIL import Image;sys.path.insert(0,'roam')
D='/home/user/nordschleife/assets/tex/';srgb=lambda c:np.where(c<=.0031308,c*12.92,1.055*np.clip(c,1e-6,1)**(1/2.4)-.055);lin=lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
def ex(f):
    r={}
    for p in OpenEXR.File(f,separate_channels=True).parts:
        for k,c in p.channels.items(): r[k.split('ViewLayer.')[-1]]=np.asarray(c.pixels,np.float32)
    return r
d,o=ex('roam/open_d.exr'),ex('roam/open_o.exr');al=np.dstack([d['Diffuse Color.'+c] for c in 'RGB']);no=np.dstack([d['Normal.'+c] for c in 'XYZ']);g=np.clip(next(v for k,v in d.items() if k.startswith('glass')),0,1);ro=np.clip(next(v for k,v in d.items() if k.startswith('gloss')),0,1);ao=o['Combined.R']/np.percentile(o['Combined.R'],97);ao=nd.zoom(np.clip(ao,0,1),2,order=1)
al=al*(1-g[...,None])+.04*g[...,None];nx,nz=no[...,0],no[...,2];rgb=srgb(np.clip(al,0,1));S=2048
Image.fromarray((np.dstack([rgb,g])*255+.5).astype(np.uint8),'RGBA').save(D+'w_open.webp',quality=90,method=6,exact=True,alpha_quality=90);r=np.where(g>.5,.03,np.maximum(ro,.2));Image.fromarray((np.clip(np.dstack([nx*.5+.5,nz*.5+.5,r,np.where(g>.5,1,.25+.75*ao)]),0,1)*255+.5).astype(np.uint8),'RGBA').resize((1024,1024),Image.LANCZOS).save(D+'w_open_n.webp',quality=90,method=6,exact=True,alpha_quality=90)
Image.open('roam/rooms.png').save(D+'w_room.webp',quality=86,method=6)
from tex import go
go('w_stone','castle_wall_varriation',[.20,.18,.15],.8,sn=512);go('w_wood','old_planks_02',[.16,.125,.09],.8,sn=512);go('r_slate','grey_roof_tiles_02',[.075,.080,.090],.7,sn=512);go('r_clay','roof_tiles_14',[.115,.070,.052],.9,sn=512);go('r_red','clay_roof_tiles_02',[.21,.072,.036],.85,sn=512);go('r_grey','grey_roof_01',[.085,.085,.088],.6,sn=512)
print();[print(n,os.path.getsize(D+n+'.webp')>>10,end=' ') for n in('w_open','w_open_n','w_room')];a=Image.fromarray((rgb*255).astype(np.uint8)).resize((1024,1024),Image.LANCZOS);a.save('shots/sheet.png')
