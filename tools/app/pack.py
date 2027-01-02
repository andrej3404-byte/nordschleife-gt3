# the folder that goes on a web server: the game, its service worker and a list of everything in it
import os,sys,json,hashlib,shutil,zipfile
S='/home/user/nordschleife/';W='/tmp/claude-0/s/004420241866/scratchpad/work/app/';O=W+'site/'
shutil.rmtree(O,ignore_errors=True);shutil.copytree(S,O);h=open(O+'index.html').read();a='<meta name="theme-color"';assert a in h;open(O+'index.html','w').write(h.replace(a,'<meta name="web-app" content="1">\n'+a,1))
L={}
for d,_,F in os.walk(O):
    for f in F: p=os.path.relpath(os.path.join(d,f),O).replace(os.sep,'/');L[p]=hashlib.sha256(open(O+p,'rb').read()).hexdigest()[:12]
ver=hashlib.sha256(json.dumps(L,sort_keys=True).encode()).hexdigest()[:10];json.dump({'ver':ver,'files':sorted(L)},open(O+'files.json','w'),separators=(',',':'));L['files.json']=ver
sw=open(W+'sw.js').read();assert '/*LIST*/{}' in sw;open(O+'sw.js','w').write(sw.replace('/*LIST*/{}',json.dumps(L,separators=(',',':'),sort_keys=True),1))
# hosts read this one: always look for a new version, never guess file types
open(O+'_headers','w').write('/*\n  Cache-Control: no-cache\n  X-Content-Type-Options: nosniff\n')
Z='/tmp/claude-0/s/004420241866/scratchpad/work/app/site.zip'
if os.path.exists(Z): os.remove(Z)
with zipfile.ZipFile(Z,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
    for d,_,F in os.walk(O):
        for f in sorted(F): p=os.path.join(d,f);z.write(p,os.path.relpath(p,O))
n=sum(len(F) for _,_,F in os.walk(O));big=max((os.path.getsize(os.path.join(d,f)),f) for d,_,F in os.walk(O) for f in F);print(n,'files, zip',os.path.getsize(Z)>>20,'MB, biggest',big[1],round(big[0]/1e6,1),'MB, version',ver)
