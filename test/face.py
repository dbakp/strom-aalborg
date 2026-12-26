# the fixed views of the street level pass, one page for all of them. python3 test/face.py ROUND "street:4+out.o1,o2:4+lm:0" [Q] [w h]   stills in shots/face/ROUND-SET-LIGHT-name.jpg. env PORT
import sys,os,subprocess
V={
 'street': '65,382,25,id=lane|-262,62,103,id=shop|-840,210,10,id=flats|-1525,89,67,id=villa|-805,-434,121,id=harbour|-141,150,10,id=square',
 'out': '-1467,267,159,id=o1|1186,1031,44,id=o2|1522,1508,80,id=o3|-1774,912,-115,id=o4|-499,-1343,32,id=o5|559,1506,4,id=o6',
 'blk': '-903,-332,-70,id=k1|797,922,86,id=k2|-1359,578,-130,id=k3|300,1100,0,id=k4|544,320,116,id=k5|6,-30,-67,id=k6',
 'foot': '60,371,-40,h=1.65,id=f1|-52,93,30,h=1.65,id=f2|-838,214,80,h=1.65,id=f3',
 'road': '-789,-5,102,c=1,id=r1|-342,188,100,c=1,id=r2|-24,163,207,c=1,id=r3',
 'lm': '526,420,77,h=2.2,f=70,p=0.16,id=nordkraft|211,132,35,h=2.2,f=70,p=0.05,id=utzon|-226,219,102,h=2.2,f=70,p=0.25,id=budolfi|221,63,277,h=2.2,f=70,p=0.05,id=slot|-19,137,227,h=2.2,f=70,p=0.2,id=stenhus|745,346,308,h=2.2,f=70,p=0.12,id=musikkens|-892,847,279,h=2.2,f=70,p=0.03,id=kunsten|-1150,884,108,h=2.2,f=70,p=0.2,id=tower|-35,188,131,h=2.2,f=70,p=0.12,id=salling|-31,210,291,h=2.2,f=70,p=0.1,id=raadhus|-215,-262,-5,h=2.2,f=70,p=0.05,id=bridge|-204,997,5,h=2.2,f=70,p=0.05,id=kennedy',
}
r,sets=sys.argv[1:3];q=sys.argv[3] if len(sys.argv)>3 else 'phoneHigh';w,h=sys.argv[4:6] if len(sys.argv)>5 else ('640','1390');L=[]
for s in sets.split('+'):
    n,_,l=s.partition(':');l=l or '4';n,_,f=n.partition('.');f=set(f.split(',')) if f else None
    for v in V[n].split('|'):
        a,i=v.rsplit(',id=',1)
        if not f or i in f: L.append(f'{a},id={n}-{l}-{i},light={l}'+(',b=1' if os.environ.get('BREAK') else ''))
os.makedirs('shots/face',exist_ok=True)
sys.exit(subprocess.call(['flock','/tmp/browser.lock','timeout','550','node','test/lookset.mjs',f'face/{r}-','|'.join(L),w,h],env={**os.environ,'Q':q,'PORT':os.environ.get('PORT','8177')}))
