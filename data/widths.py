# How wide a street really is, kerb to kerb, from its OSM tags (Danish road standards where a tag is missing)
W={'motorway':11.5,'motorway_link':5.5,'primary':8,'secondary':7.5,'tertiary':7,'primary_link':5,'secondary_link':5,'tertiary_link':5,'residential':6,'unclassified':6.2,'living_street':5.2,'busway':6.5,'service':4,'pedestrian':6,'cycleway':2.4,'footway':1.8,'path':1.6,'track':2.8,'steps':2}
AISLE={'driveway':3,'parking_aisle':5.5,'drive-through':3.2,'alley':3.4}
MAIN=('motorway','primary','secondary','tertiary','primary_link','secondary_link','tertiary_link')
def num(v,d=0):
    try: return float(str(v).split()[0].split(';')[0].replace(',','.'))
    except Exception: return d
def width(g):
    k=g['highway'];w=num(g.get('width'))
    if 1<w<30: return w
    one=g.get('oneway') in('yes','-1') or g.get('junction')=='roundabout';n=num(g.get('lanes'))
    if n: w=n*(3.75 if k.startswith('motorway') else 3.25 if k in MAIN else 3.0)+(.6 if k in MAIN else .2 if n>1 else 1.) # a gutter each side; one lane is never under four metres
    elif k in('primary','secondary','tertiary') and one: w=4.4
    else: w=AISLE.get(g.get('service'),W.get(k,3)) if k=='service' else W.get(k,3)
    if k in('residential','unclassified','tertiary','living_street'): # parking lanes on the carriageway
        for s in('left','right'):
            p=g.get('parking:both') or g.get('parking:'+s);o=g.get('parking:%s:orientation'%s) or g.get('parking:both:orientation')
            if p in('lane','street_side') or p=='yes': w+=(2.0 if o in(None,'parallel') else 4.6) if p!='street_side' else 0
    return min(w,17 if not k.startswith('motorway') else 20)
