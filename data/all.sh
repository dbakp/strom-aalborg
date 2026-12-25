#!/bin/sh
# The whole town from data/raw.json, about twelve minutes. PORT: the server that shows this folder (for the phone pictures). TRACKS=1 fits the race routes anew first
# The town is built twice: what is raised, dug out or cut away (data/decks.py, data/passages.py) needs the heights and the streets of the first time
cd "$(dirname "$0")/.." && set -e
[ -n "$TRACKS" ] && python3 data/route.py
[ -f data/net.bin ] || python3 data/net.py
python3 data/city.py | tail -3
python3 data/streets.py
python3 data/net.py | tail -2
python3 data/city.py | tail -12
python3 data/net.py | tail -2
python3 data/alts.py
python3 data/streets_mesh.py
python3 data/solid.py
python3 data/pack.py
python3 data/yards.py | tail -3
python3 data/shoplight.py
python3 data/marks.py
python3 data/check_clear.py            # no house on a street, no street narrower than a car
node test/ground1k.mjs && python3 test/ground1k.py
ls -l assets
# afterwards, if a start picture changed: node test/seen.mjs (what the first pictures need); if a race changed length: node test/goals.mjs
