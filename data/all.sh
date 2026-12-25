#!/bin/sh
# The whole town from data/raw.json, about five minutes. PORT: the server that shows this folder (for the phone pictures). TRACKS=1 fits the race routes anew first
cd "$(dirname "$0")/.." && set -e
[ -n "$TRACKS" ] && python3 data/route.py
python3 data/streets.py
[ -f data/net.bin ] || python3 data/net.py
python3 data/city.py | tail -12
python3 data/net.py | tail -2          # again: the deck of the bridge is known now
[ -n "$TRACKS" ] && python3 data/alts.py
python3 data/streets_mesh.py
python3 data/solid.py
python3 data/pack.py
python3 data/yards.py | tail -3
python3 data/shoplight.py
python3 data/marks.py
node test/ground1k.mjs && python3 test/ground1k.py
ls -l assets
