# picture of data/net.bin: python3 data/netview.py OUT x0 z0 size px_per_m
import pickle,sys,json,numpy as np,cv2,shapely
from shapely.geometry import box
O=pickle.load(open('data/net.bin','rb'));D=json.load(open('data/raw.json'));COL={'gravel':(150,190,205),'path':(170,170,180),'service':(150,150,150),'slab':(205,205,205),'square':(190,205,225),'cycle':(200,150,120),'asphalt':(95,95,95),'sett':(110,125,150),'kerb':(235,235,235),'kerb2':(235,235,235)}
def draw(out,x0,z0,sz,k,lines=True):
    M=int(sz*k);im=np.full((M,M,3),(170,205,180),np.uint8);b=box(x0,-z0-sz,x0+sz,-z0);P=lambda q:np.round((np.asarray(q)[:,:2]*[1,-1]-[x0,z0])*k*16).astype(np.int32)
    def fill(g,c):
        for p in (g.geoms if hasattr(g,'geoms') else [g]):
            if p.geom_type=='Polygon': cv2.fillPoly(im,[P(p.exterior.coords),*[P(i.coords) for i in p.interiors]],c,cv2.LINE_AA,4)
    for n,c in COL.items(): [fill(shapely.clip_by_rect(g,*b.bounds),c) for g in O[n]]
    for p in O['paint']:
        if p.intersects(b): fill(p,(250,250,250))
    for h in D['b']:
        for m in [h['p']] if 'p' in h else [m['p'] for m in h.get('m',[]) if m['r']!='inner']:
            q=np.array(m,float).reshape(-1,2)/10
            if len(q)>2 and abs(q[0,0]-x0)<sz*2 and abs(-q[0,1]-z0)<sz*2: cv2.fillPoly(im,[P(q)],(70,80,130),cv2.LINE_AA,4)
    if lines:
        for h in D['h']:
            if h['t']=='w' and 'p' in h and h['g'].get('highway') in('primary','secondary','tertiary','residential','unclassified','living_street','secondary_link','tertiary_link','pedestrian'): cv2.polylines(im,[P(np.array(h['p'],float).reshape(-1,2)/10)],False,(255,60,0),1,cv2.LINE_AA,4)
    cv2.imwrite(out,im)
if __name__=='__main__': a=sys.argv;draw(a[1],*map(float,a[2:6]))
