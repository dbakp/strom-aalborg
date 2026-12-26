# Fair width test: across each race line every 10 m, metres of real asphalt (both halves of a dual street) against what the old ribbon painted. python3 data/crosswidth.py tracks.json
import json,sys,pickle,numpy as np,shapely
N=pickle.load(open('data/net.bin','rb'));A=[p for k in('asphalt','sett') for g in N[k] for p in shapely.get_parts(g)];SQ=[p for g in N['square'] for p in shapely.get_parts(g)];T=shapely.STRtree(A+SQ)
for id,t in json.load(open(sys.argv[1]))['tracks'].items():
    q=np.c_[t['x'],t['n']];d=np.gradient(q,axis=0);d/=np.hypot(*d.T)[:,None];r=np.c_[d[:,1],-d[:,0]];w=[];b=[]
    for i in range(0,len(q),5):
        hw=t['hw'][i];s=np.arange(-hw,hw+.01,.25);p=shapely.points(q[i]+r[i]*s[:,None]);h=np.zeros(len(s),bool);h[T.query(p,predicate='intersects')[0]]=1;w.append(h.mean()*2*hw);b.append(2*hw)
    print('%-8s ribbon asphalt %.1f m, real asphalt under it %.1f m (%.0f%% of the ribbon was not road)'%(id,np.mean(b),np.mean(w),100*(1-np.sum(w)/np.sum(b))))
