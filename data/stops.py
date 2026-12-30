# The bus stops of the free drive with their real names, from the wide OpenStreetMap extract. python3 -I data/stops.py [extract]   writes assets/w/stops.json: [[x, z, name], ...] in tenths of a metre, x east, z south
import json,math,sys,os
HERE=os.path.dirname(os.path.abspath(__file__));SRC=sys.argv[1] if len(sys.argv)>1 else '/home/claude/wide/aalborg-wide.json'
KY=1113200.;KX=KY*math.cos(math.radians(57.05));LA0,LO0=57.05,9.922;W=json.load(open(SRC));S=W['scale'];out=[];seen={}
for e in W['els']:
    g=e.get('g') or {}
    if not g.get('name') or not (g.get('highway')=='bus_stop' or g.get('public_transport')=='platform' and g.get('bus')=='yes'): continue
    ll=e['ll'];n=len(ll)//2;la=sum(ll[0::2])/n/S;lo=sum(ll[1::2])/n/S;x=round((lo-LO0)*KX);z=-round((la-LA0)*KY)
    k=(g['name'],round(x/120),round(z/120))
    if k in seen: continue
    seen[k]=1;out.append([x,z,g['name']])
json.dump(out,open(HERE+'/../assets/w/stops.json','w'),ensure_ascii=False,separators=(',',':'));print(len(out),os.path.getsize(HERE+'/../assets/w/stops.json'))
print(sorted({n for x,z,n in out if abs(x)<16000 and abs(z)<16000}))
