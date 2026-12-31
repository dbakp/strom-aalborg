# The places of the street survey (data/STREETVIEW.md) as cameras for test/aal.mjs: a point on the named street next to the coordinates of the survey, looking along it. python3 data/aalspots.py   writes test/aalspots.json; needs data/wide/streets.json
import json,math
S=json.load(open('data/wide/streets.json'));kx=111320*math.cos(math.radians(57.05))
# name, lat, lon, street, look (compass degrees, the nearer way along the street is taken), metres to the right of the middle, what the survey says
L=[('bispensgade',57.04925,9.9190,'Bispensgade',270,0,'Pedestrian, 8 to 10 m, grey granite slabs with darker sett bands. 3 storeys, cream and white render and red brick, bays, tiled roofs with dormers. 95 percent shops: flat boards or letters 40 to 60 cm, small square projecting signs, black white red awnings, A-boards. Danish flags on strings. Dome lamp on a wire.'),
('osteraagade',57.04915,9.92195,'Østerågade',0,3,'Yellow and red half-timbered merchant house, Jens Bangs Stenhus with ornate gables, tall white gabled buildings. Pink-grey and grey slabs, young trees, black bins, disc-head lamps, two asphalt lanes. Fjord at the north end.'),
('nytorv',57.04845,9.92135,'Nytorv',90,0,'White bank with black mansard and dormers, small green bank letters on the roof edge. Granite setts in bands, large slabs, young trees ringed by benches, black bollards.'),
('gammeltorv',57.04815,9.9201,'Gammeltorv',230,0,'Open cobbled square. Buff stone mid-century block with red creeper, yellow rendered old town hall with dark roof, red brick neighbour. Few signs.'),
('algade',57.0479,9.9184,'Algade',100,0,'Pale stone bank, red brick museum with cream base, white house with red tile roof. Mixed grey setts, young trees in rust-red grates, slim dark lamp posts. White church tower with dark spire.'),
('boulevarden',57.0465,9.9192,'Boulevarden',20,4,'Two lanes, double white line, kerbside parking. 4 storeys c. 1900, red brick, salmon and white render, bays, arched windows. 80 percent shops and offices, small lettering, A-boards. Slab pavement, bike hoops, young trees, disc lamps.'),
('jomfruane',57.0503,9.9189,'Jomfru Ane Gade',180,0,'NOT SEEN by the survey. Inference: black or dark fascias with gold or white letters, awnings, menu boards, warm window light, perhaps a little tube light.'),
('braskensgade',57.0480,9.9229,'Braskensgade',180,0,'Yellow brick 4 to 5 storeys, curved metal door canopy, white multi-storey car park, blue P signs. Salling: tall dark vertical-clad box with white script letters 1.5 m.'),
('sondergade',57.0462,9.9252,'Søndergade',110,0,'Narrow old street, one asphalt lane, sett gutters. Red brick over grey-blue ground floor, ochre houses, 1 to 2 storey cottages in yellow, maroon, pale green, white with red pantiles. No shop signs.'),
('vesterbro',57.0480,9.9158,'Vesterbro',200,3,'4 to 6 storey red and red-brown brick blocks of the 1930s to 50s, flat rows of white windows, rounded corners. Shops 70 percent, one flat board per unit. 4 to 5 lanes, raised cycle tracks, dome lamps on span wires.'),
('vesterbrobro',57.0503,9.91655,'Vesterbro',10,3,'Red brick flats with projecting bays and balconies; low white commercial box with blue panel; brown mansard over a blue band. Tall masts at the bridge.'),
('christiansgade',57.0443,9.9190,'Christiansgade',100,0,'3 to 4 storeys, red brick with arched dark green windows, grey-white rusticated ground floor with cobalt door, raised basements. No shop signs.'),
('danmarksgade',57.0452,9.9205,'Danmarksgade',100,0,'Red brick 4 storeys with charcoal ground floor, glass canopy, brick garden wall, cargo bikes.'),
('slotspladsen',57.0494,9.9250,'Slotspladsen',60,0,'Aalborghus: white walls, red tile roof, low ranges, lawn ramparts with large trees. Utzon Center: grey-beige brick between pale piers, pale zinc roofs folded to sharp peaks.'),
('toldbod',57.0499,9.9229,'Nyhavnsgade',285,0,'Toldbod: red brick customs house with sandstone dressings, gables, dark roof, on a wide pale slab plaza with flagpoles.'),
('musikkens',57.0475,9.9312,'Nyhavnsgade',100,-6,'Musikkens Hus: large white and pale panels with round porthole windows, a sloping white wedge, dark glazed base. Nordkraft: red brick, tall arched white multi-pane windows, teal gates, taller halls behind.'),
('station',57.0431,9.9177,'John F. Kennedys Plads',200,0,'Station: red brick on grey stone base with stone dressings. Forecourt with glass shelters, twin-globe lamp posts, yellow and blue buses.'),
('jyllandsgade',57.0424,9.9262,'Jyllandsgade',90,4,'Main road, pollarded trees, brick blocks 4 to 5 storeys, blue P signs.'),
('kastetvej',57.0523,9.9100,'Kastetvej',292,2,'Vestbyen: dense red brick tenements 3 to 5 storeys, dark or red pantiles, new black balconies, kerbside parking, hanging lamps on wires. Shops under 10 percent, a corner shop board.'),
('oegade',57.0427,9.9365,'Fyensgade',90,0,'Oegade quarter: long uniform red brick blocks 4 storeys, white windows, balconies, angled parking, grass strips with big trees. No signs.'),
('vejgaard',57.0400,9.9497,'Skolegade',335,0,'Vejgaard: detached and semi-detached red brick, yellow brick and white houses, red or black pantiles, clipped hedges, garden walls, grey post lamps.'),
('hasseris',57.0445,9.8895,'Bodilsvej',90,0,'Large villas and 1960s flat-roof houses, tall birches, high clipped hedges, carports. Thin grey posts far apart. No signs.'),
('norresundby',57.0593,9.9200,'Nygade',90,0,'Sett-paved shopping streets, new yellow brick blocks, older red brick and lilac-grey render, a white block with red panels.'),
('norrevilla',57.0634,9.9222,'Kapelvej',20,0,'Hilly villa streets with red brick and beech hedges.'),
('skalborg',57.0167,9.8874,'Langholtvej',12,0,'1970s bungalows, buff brick, dark roofs, open lawns; row houses in buff brick with brown frames.'),
('hjulmager',57.0395,9.9268,'Hjulmagervej',90,0,'Light industry: sheds with company boards, chain link fences, grass verges, tall single-head masts.')]
# places by hand: an open square has no line to look along
HAND={'jomfruane':(-198.5,36,188),'hasseris':(-2010,576,339),'norresundby':(-180,-1091,130),'station':(-262,735,236),'slotspladsen':(212,46,262),'toldbod':(14,14,68),'utzon':(218,38,110)}
L.insert(14,('utzon',57.0497,9.9258,'Slotspladsen',110,0,'Utzon Center: grey-beige brick walls between pale concrete piers, pale standing-seam zinc roofs folded to sharp peaks, lawns and young trees.'))
out=[]
for n,la,lo,st,look,off,txt in L:
    x=(lo-9.922)*kx;z=-(la-57.05)*111320;b=None
    for e in S['e']:
        if st and (e[8]<0 or S['names'][e[8]]!=st) or e[2]>4: continue
        p=[S['n'][e[0]],*[e[7][i:i+2] for i in range(0,len(e[7]),2)],S['n'][e[1]]]
        for a,c in zip(p,p[1:]):
            dx,dz=c[0]-a[0],c[1]-a[1];l=dx*dx+dz*dz or 1;t=max(0,min(1,((x-a[0])*dx+(z-a[1])*dz)/l));px,pz=a[0]+dx*t,a[1]+dz*t;d=math.hypot(x-px,z-pz)
            if b is None or d<b[0]: b=(d,px,pz,math.degrees(math.atan2(dx,-dz))%360)
    if b is None: print('no street',st);continue
    h=b[3] if abs((b[3]-look+180)%360-180)<90 else (b[3]+180)%360
    if b[0]>90 or abs((h-look+180)%360-180)>60: print('look at',n,b,h)
    if n in HAND: b=(0,*HAND[n][:2]);h=HAND[n][2]
    r=math.radians(h);out.append(dict(n=n,x=round(b[1]+math.cos(r)*off,1),z=round(b[2]+math.sin(r)*off,1),h=round(h),t=txt));print(n,out[-1]['x'],out[-1]['z'],out[-1]['h'],'%.0f m off'%b[0])
json.dump(out,open('test/aalspots.json','w'),indent=0,ensure_ascii=False)
