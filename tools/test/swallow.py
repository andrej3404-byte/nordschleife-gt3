# finds line comments that swallow code behind them
import re,glob
n=0
for f in glob.glob('/home/user/nordschleife/js/*.js'):
    for i,l in enumerate(open(f),1):
        for m in re.finditer(r'(?<![:"\'`/\\])//',l):
            t=l[m.end():]
            if len(re.findall(r'[;{}]',t))>=3 and l[:m.start()].strip(): n+=1;print(f.split('/')[-1],i,t[:120].strip())
print('suspects',n)
