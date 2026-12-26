# What a local sees as wrong (round 12)

Scripts: `python3 data/audit2.py` (numbers), `data/overlay.py` (pictures). Overlays: `data/overlays/before_all.jpg` (whole extract, .4 px a metre), `before_A1..C3.jpg` (1 km tiles, 1.5 px a metre: A west -1600, B centre -600, C east 400; 1 north z -1000, 2 z 0, 3 z 1000).
Blue: OSM car streets. Green: OSM foot and cycle ways. Red: street graph of the drive. Orange: race ribbon asphalt, pale orange its pavement. Grey: asphalt in the ground picture. Black: water.

The old audit (`data/audit.py`) only asked whether the street GRAPH lies on the OSM lines. It does (median 0.00 m, 95th percentile 0.48 m). The graph is invisible. What is seen and driven on was never measured.

## First: from the station to Nordkraft (the owner's own example)
"The Main Street from the train station towards Nordkraft is different and way longer." He is right, and the reason is not scale. `python3 data/axis.py` drives every plausible way in OSM and in the game's street graph:

| way | OSM | game before | game now |
|---|---|---|---|
| Boulevarden, Østerågade, Nytorv | 1686 m | **2241 m (+33 %)** | 1689 m (+0.2 %) |
| Boulevarden, Østerågade, Nyhavnsgade | 2235 m | **2540 m (+14 %)** | 2235 m |
| Jyllandsgade | 1402 m | 1402 m | 1402 m |
| shortest (Jyllandsgade, Ågade, Danmarksgade) | 1150 m | 1150 m | 1150 m |

Østerågade was cut at Nytorv and Nytorv itself was cut in several places. `data/streets.py` threw away every stretch where a coarse picture of the houses came too close: 53 loose ends in the middle of streets that go on in life (`data/looseends.py`). Steering help, taxi routes and traffic went round by Adelgade, C.W. Obels Plads and Bispensgade. Jyllandsgade had the right length but not the right look: one sheet of asphalt up to 21 m wide, no island, no cycle tracks.
Bends: the Nytorv way turns 1156 degrees in the game against 976 in OSM, so one short stretch there is still taken differently (3 m in all).

## Position, scale, orientation: right
raw.json is already projected: tenths of a metre, x east, y north, origin 57.050 N 9.922 E, no rotation, no mirror. In the game z = -north. Fjord north of the centre, Nørresundby north of the fjord, station south, Vesterbro runs onto Limfjordsbroen, Jomfru Ane Gade is just south of the harbour. Metres per degree are those of a sphere (111320, times cos 57.05), so the town is 0.25 % too narrow east to west and 0.04 % short north to south: 3 m over 1.3 km. Not what he sees.

## Wrong before this round, in order of harm
1. **The six race routes were laid over the town in free drive too, as ribbons of asphalt that are not the real streets.** 16.3 km of ribbon, 12.6 to 16.6 m wide. Of what they painted as road, 30 % (harbour) to 56 % (vestby) is not road in life: it is pavement, cycle track, island or verge (`data/crosswidth.py`). Corners were smoothed to 14 to 19 m. These are Vesterbro, Borgergade, Østerågade, Boulevarden, Jyllandsgade, Nyhavnsgade, Kastetvej: the streets everybody knows. Every junction on them lost its corners, islands, slip lanes and crossings.
   Correction: the first version of this file said "off the real line, worst 25.6 m" and compared widths of 16 m with 6 to 10 m. Both were unfair. The 25.6 m was Toldbod Plads, a walking street the script did not count, and the widths set a whole dual street against one half of it. Counted properly the race lines were off by 0.7 to 2.0 m on average, 5.8 to 10.4 m at worst, and on dual streets most of that is on purpose: the line runs along the island.
2. **The pedestrian heart of the town is not drawn.** Only 8 % of pedestrian streets has any surface: Bispensgade, Algade, Gravensgade, Jomfru Ane Gade, Nytorv, Gammeltorv, Slotspladsen show as the gravel of a back yard. Cycle tracks 41 % (where they fall under a widened road), footways 12 %, paths 4 %. Vesterbro has no cycle tracks at all.
3. **Nearly half of the town is missing.** The extract holds 358 km of car streets; 194 km (54 %) can be reached. Vejgaard, Hadsundvej, the motorway E45 and its links, Øster Uttrup Vej, most of Nørresundby and Lindholm, and Hasseris west of the ring are bare grass. 9,753 houses over 40 m2 in the extract, 4,822 in the box, and those more than 540 m from a race route were dropped too.
4. Widths are class averages; lanes with tags are used, parking lanes are not. Phones see kerbs through a picture of 3 m a dot.
5. `data/streets.py` moved lines up to 1.7 m off house walls and cut streets that a 2 m picture of the houses said were blocked.
6. Things placed to suit the wide ribbons: Cimbrertyren stands 20 m from its real place (OSM x -340.7, z 36.2; game x -327, z 50.5).

## Levels and height
Heights come from a real height grid (160 x 130 points, about 36 m), smoothed: the hills are true (tower 32 m, Hasseris 44 m, Nytorv 9 m). The land is one sheet, so only Limfjordsbroen is a real bridge. Meeting at grade in the game but not in life: Østre Allé over the railway and the Østerå (x -340 to -20, z 1133 to 1210), Dag Hammarskjølds Gade (0, 1071), the bus and service bridges at Kennedy Arkaden (-225, 980 to 1150), Vesterbro over the old railway cutting, now a cycle path (-506, 393), Kærlundsvej under Østre Allé (-546, 1066), motorway bridges at Øster Uttrup Vej. In the graph they are not joined (OSM has no shared node), so traffic does not turn there.

## Names
3,535 named stretches: every one carries the OSM name of its place.

## After this round
`data/overlays/after_all.jpg`, `after_A0..D3.jpg` (1 km tiles, A x -1600, B -600, C 400, D 1400; 0 z -2000, 1 -1000, 2 0, 3 1000): the surfaces as the game draws them, OSM centre lines blue, race barriers red.

| | before | after |
|---|---|---|
| car streets of the extract inside the playable box | 194 of 358 km (54 %) | 314 km (88 %) |
| position error of public streets, median / 95 % | 0.00 / 0.48 m | 0.00 / 0.46 m |
| points more than 3 m from a drivable line | 1.8 % | 0.7 % |
| streets cut where they go on in life | 53 | 1 (Strøybergsvej, x -2138); 20 more stop at a tunnel or a passage in a house |
| walking streets drawn | 8 % | 98 % |
| cycle tracks / footways / paths drawn | 41 / 12 / 4 % | 97 / 98 / 98 % |
| asphalt of the race ribbons that is not road | 30 to 56 % | no ribbon but on the deck of Limfjordsbroen |
| houses drawn | about 7,400 (worked out from the old rule) | 9,447 of 9,753 over 40 m2 and sheds in the middle |
| names of stretches against OSM | 0 of 3,535 wrong | 0 wrong |

Not 1:1 yet:
- The motorway tunnel under the fjord is closed at the north mouth with a barrier (it would leave the map).
- The disused railway path over Vesterbro (-506, 393) crosses at grade; the parking deck on Kennedy Arkaden and the ramps inside car parks cannot be driven.
- Kærlundsvej is dug 2.3 m down under Østre Allé, by eye: OpenStreetMap has no height. The heights of the raised streets (11.0, 13.4 and 9.5 m) and their 5.5 % ramps are estimates too.
- 347 houses were cut back, 3,616 m2 in all, where the drawn outline stood on a carriageway (worst: the works hall at 542, -550 and garages at 913, 1152).
- A few lanes are narrower than in life because a hand made landmark stands close: Cortesgyde (-94, 169), Tiendeladen (-326, 196), (96, -925), (-296, 566). Passages through landmarks are closed.
- The race corridor between the barriers takes in cycle track and pavement where the carriageway is narrower than 10 to 12 m.
- In the outer area: houses over 100 m2 only, villas as plain rectangles. Pavements are 2.2 to 2.5 m where OpenStreetMap does not map them. No rails are drawn.
Checked by data/check_clear.py (every carriageway against every house and wall) and test/handle.mjs (every street driven both ways).
