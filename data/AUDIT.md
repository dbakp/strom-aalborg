# What a local sees as wrong (round 12)

Scripts: `python3 data/audit2.py` (numbers), `data/overlay.py` (pictures). Overlays: `data/overlays/before_all.jpg` (whole extract, .4 px a metre), `before_A1..C3.jpg` (1 km tiles, 1.5 px a metre: A west -1600, B centre -600, C east 400; 1 north z -1000, 2 z 0, 3 z 1000).
Blue: OSM car streets. Green: OSM foot and cycle ways. Red: street graph of the drive. Orange: race ribbon asphalt, pale orange its pavement. Grey: asphalt in the ground picture. Black: water.

The old audit (`data/audit.py`) only asked whether the street GRAPH lies on the OSM lines. It does (median 0.00 m, 95th percentile 0.48 m). The graph is invisible. What is seen and driven on was never measured.

## Position, scale, orientation: right
raw.json is already projected: tenths of a metre, x east, y north, origin 57.050 N 9.922 E, no rotation, no mirror. In the game z = -north. Fjord north of the centre, Nørresundby north of the fjord, station south, Vesterbro runs onto Limfjordsbroen, Jomfru Ane Gade is just south of the harbour. Metres per degree are those of a sphere (111320, times cos 57.05), so the town is 0.25 % too narrow east to west and 0.04 % short north to south: 3 m over 1.3 km. Not what he sees.

## Wrong, in order of harm
1. **The six race routes are laid over the town in free drive too, and they are not the real streets.** 16.3 km of ribbon built 12.6 to 16.6 m wide where the carriageway is 6.1 to 9.9 m. Their line is smoothed (corner radius 14 to 19 m), pushed between the two halves of dual streets and rubs out the island between them. Off the real centre line: harbour mean 2.2 m, worst 25.6, 38 % of it more than 3 m off; bridge 18 %, ostby 15 %, vestby 10 %. These are Vesterbro, Borgergade, Østerågade, Boulevarden, Nyhavnsgade, Kastetvej: the streets everybody knows. Every junction on them loses its corners, islands, slip lanes and crossings.
2. **The pedestrian heart of the town is not drawn.** Only 8 % of pedestrian streets has any surface: Bispensgade, Algade, Gravensgade, Jomfru Ane Gade, Nytorv, Gammeltorv, Slotspladsen show as the gravel of a back yard. Cycle tracks 41 % (where they fall under a widened road), footways 12 %, paths 4 %. Vesterbro has no cycle tracks at all.
3. **Nearly half of the town is missing.** The extract holds 358 km of car streets; 194 km (54 %) can be reached. Vejgaard, Hadsundvej, the motorway E45 and its links, Øster Uttrup Vej, most of Nørresundby and Lindholm, and Hasseris west of the ring are bare grass. 9,753 houses over 40 m2 in the extract, 4,822 in the box, and those more than 540 m from a race route were dropped too.
4. Widths are class averages; lanes with tags are used, parking lanes are not. Phones see kerbs through a picture of 3 m a dot.
5. `data/streets.py` moved lines up to 1.7 m off house walls and cut streets that a 2 m picture of the houses said were blocked.
6. Things placed to suit the wide ribbons: Cimbrertyren stands 20 m from its real place (OSM x -340.7, z 36.2; game x -327, z 50.5).

## Levels and height
Heights come from a real height grid (160 x 130 points, about 36 m), smoothed: the hills are true (tower 32 m, Hasseris 44 m, Nytorv 9 m). The land is one sheet, so only Limfjordsbroen is a real bridge. Meeting at grade in the game but not in life: Østre Allé over the railway and the Østerå (x -340 to -20, z 1133 to 1210), Dag Hammarskjølds Gade (0, 1071), the bus and service bridges at Kennedy Arkaden (-225, 980 to 1150), Vesterbro over the old railway cutting, now a cycle path (-506, 393), Kærlundsvej under Østre Allé (-546, 1066), motorway bridges at Øster Uttrup Vej. In the graph they are not joined (OSM has no shared node), so traffic does not turn there.

## Names
3,535 named stretches: every one carries the OSM name of its place.
