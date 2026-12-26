# The wide extract (all of Aalborg and Nørresundby) in the form of data/raw.json, cut into blocks of 2 x 2 tiles so that no script ever holds it whole.
# python3 -I data/wide.py [extract]   writes data/wide/b_<i>_<j>.json (one block and a rim of 160 m), data/wide/elev.json and data/wide/meta.json. Same projection as raw.json:
# tenths of a metre, x east, y north, origin 57.050 N 9.922 E, metres per degree of a sphere. What is already in raw.json is taken from there, so the middle of the town stays as it is
import json,math,sys,os,time
import numpy as np
HERE=os.path.dirname(os.path.abspath(__file__));SRC=sys.argv[1] if len(sys.argv)>1 else '/home/claude/wide/aalborg-wide.json';OUT=HERE+'/wide';os.makedirs(OUT,exist_ok=True)
KY=1113200.;KX=KY*math.cos(math.radians(57.05));LA0,LO0=57.05,9.922
GX,GN,TS=-2340.,2016.,792. # the grid of the street mesh (data/city.py, data/streets_mesh.py), two of its tiles a side
CORE=(-2340.,-1944.,2412.,2016.);INNER=(-1944.,-1548.,2016.,1620.);RIM=160. # INNER: where raw.json has every street. Round it the street mesh comes with the tiles (data/tiles.py)
t0=time.time();CR=json.load(open(HERE+'/raw.json'));core={(e['t'],e['i']):(k,e) for k in 'bhn' for e in CR[k]}
W=json.load(open(SRC));els=W.pop('els');S=W['scale'];bb=W['bbox'];print('elements',len(els),'in raw.json',len(core))
ways={e['i']:e for e in els if e['t']=='w'};nodes={e['i']:e for e in els if e['t']=='n'}
def proj(ll):
    a=np.asarray(ll,float).reshape(-1,2)/S;return np.round(np.c_[(a[:,1]-LO0)*KX,(a[:,0]-LA0)*KY]).astype(int)
# proof of the projection: every point that both files have
d=[]
for k,(l,e) in core.items():
    w=(ways if k[0]=='w' else nodes if k[0]=='n' else {}).get(k[1])
    if w is not None and 'p' in e and len(e['p'])==len(w['ll']): d.append(np.abs(proj(w['ll'])-np.array(e['p']).reshape(-1,2)).max(1))
d=np.concatenate(d)/10.;print('points in both files %d: the same to the decimetre %.3f %%, rms of the rest left out under .5 m %.3f m, moved on the map since %d'%(len(d),100*(d<=.11).mean(),float((d[d<.5]**2).mean()**.5),int((d>=.5).sum())))
def kind(e):
    g=e['g']
    if 'highway' in g or 'railway' in g: return 'h' if e['t']!='n' or 'highway' in g else 'n'
    return 'b' if e['t']!='n' and ('building' in g or 'building:part' in g) else 'n'
x0t=math.ceil(((bb[0]-LO0)*KX/10-GX)/TS);x1t=math.floor(((bb[2]-LO0)*KX/10-GX)/TS);n1t=math.floor(((bb[3]-LA0)*KY/10-GN)/TS);n0t=math.ceil(((bb[1]-LA0)*KY/10-GN)/TS) # whole tiles inside the extract
print('tiles x',x0t,'..',x1t-1,' n',n0t,'..',n1t-1)
B={};cnt={'core':0,'new':0,'left out':0,'relations':0}
def give(k,o,a): # to every block it touches
    lo=a.min(0)/10-RIM;hi=a.max(0)/10+RIM
    for i in range(math.floor((lo[0]-GX)/TS/2),math.floor((hi[0]-GX)/TS/2)+1):
        for j in range(math.floor((lo[1]-GN)/TS/2),math.floor((hi[1]-GN)/TS/2)+1): B.setdefault((i,j),[]).append((k,o))
OTH=[]
for e in els:
    c=core.get((e['t'],e['i']))
    if c and 'p' in c[1]: k,o=c;a=np.array(o['p']).reshape(-1,2);cnt['core']+=1
    elif e['t']=='r':
        m=[{'r':x[2] or 'outer','p':proj(ways[x[1]]['ll']).ravel().tolist()} for x in e['m'] if x[0]=='w' and x[1] in ways]
        if not m: continue
        a=np.concatenate([np.array(x['p']).reshape(-1,2) for x in m]);k=kind(e);o={'t':'r','i':e['i'],'g':e['g'],'m':m};cnt['relations']+=1
        if e['g'].get('type') not in('multipolygon',None) : continue
    else:
        a=proj(e['ll']);k=kind(e);q=a/10.
        if k=='h' and (q[:,0]>INNER[0]).all() and (q[:,0]<INNER[2]).all() and (q[:,1]>INNER[1]).all() and (q[:,1]<INNER[3]).all(): cnt['left out']+=1;continue # streets drawn since then in the middle: the race tracks and the street mesh do not know them
        if not e['g'] and k=='n': continue
        o={'t':e['t'],'i':e['i'],'g':e['g'],'p':a.ravel().tolist()};cnt['new']+=1
        if k=='h' and e['g'].get('tunnel')=='yes' and e['g'].get('highway') in('motorway','motorway_link','primary','secondary','tertiary','residential','unclassified','living_street') and np.hypot(*np.diff(q,axis=0).T).sum()<80: o['g']={t:v for t,v in e['g'].items() if t not in('tunnel','layer')};cnt['short tunnels opened']=cnt.get('short tunnels opened',0)+1 # what crosses above crosses at the same level: the land is one sheet
    g=o['g']
    if g.get('natural')=='coastline': OTH.append(['coast',o['p']])
    if g.get('place') in('suburb','quarter','neighbourhood','town','city') and e['t']=='n': OTH.append(['place',g.get('name'),g['place'],*(a[0]/10.).tolist()])
    if k=='h' and g.get('highway','').startswith('motorway') and e['t']=='w' : OTH.append(['motorway',o['p']])
    give(k,o,a)
print(cnt,'blocks',len(B),'%.0f s'%(time.time()-t0));del els,ways,nodes
n=0
for (i,j),L in B.items():
    if not(2*i+1>=x0t and 2*i<x1t and 2*j+1>=n0t and 2*j<n1t): continue
    json.dump({'src':CR['src'],'la0':LA0,'lo0':LO0,'unit':'dm',**{k:[o for q,o in L if q==k] for k in 'bhn'}},open(f'{OUT}/tmp','w'),separators=(',',':'),ensure_ascii=False);os.replace(f'{OUT}/tmp',f'{OUT}/b_{i}_{j}.json');n+=1
json.dump(W['elev'],open(OUT+'/elev.json','w'));json.dump(dict(gx=GX,gn=GN,ts=TS,tiles=[x0t,n0t,x1t,n1t],core=CORE,places=[o[1:] for o in OTH if o[0]=='place'],coast=[o[1] for o in OTH if o[0]=='coast'],motorway=[o[1] for o in OTH if o[0]=='motorway']),open(OUT+'/meta.json','w'),ensure_ascii=False);print('blocks written',n)
# heights: the two grids at the same places
E=CR['elev'];F=W['elev'];h0=np.array(E['h'],float).reshape(E['NY'],E['NX']);h1=np.array(F['h'],float).reshape(F['NY'],F['NX'])
def at(E,h,lo,la): u=(lo-E['W'])/(E['E']-E['W'])*(E['NX']-1);v=(la-E['S'])/(E['N']-E['S'])*(E['NY']-1);i=np.clip(u.astype(int),0,E['NX']-2);j=np.clip(v.astype(int),0,E['NY']-2);a=u-i;b=v-j;return (h[j,i]*(1-a)+h[j,i+1]*a)*(1-b)+(h[j+1,i]*(1-a)+h[j+1,i+1]*a)*b
lo,la=np.meshgrid(np.linspace(9.88,9.965,300),np.linspace(57.031,57.071,240));q=at(F,h1,lo,la)-at(E,h0,lo,la);print('heights, new less old: mean %.2f m, median of the size %.2f, 95 %% %.2f, over 1 m at %.1f %% of the places; flipped it would be %.1f'%(q.mean(),np.median(abs(q)),np.percentile(abs(q),95),100*(abs(q)>1).mean(),np.median(abs(at(F,h1[::-1],lo,la)-at(E,h0,lo,la)))))
