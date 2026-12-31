#!/bin/sh
# The wide town of the free drive, after data/all.sh (the middle). JOBS: how many blocks at once (each about 400 MB). CACHE=1 keeps the streets and houses of the last time, CACHE=net only the streets, SKIP=1 leaves out blocks that are done
cd "$(dirname "$0")/.." && set -e
[ -f data/wide/meta.json ] && [ -z "$FRESH" ] || python3 -I data/wide.py ${EXTRACT:-/home/claude/wide/aalborg-wide.json}
python3 data/packfiles.py unpack
python3 data/wide_base.py
python3 data/tiles.py ${BLOCKS:-all}
python3 data/seams.py
node data/plates.mjs
python3 data/wide_pack.py walls
node data/net_pre.mjs
node data/signs_pre.mjs
python3 data/wide_pack.py base
python3 data/packfiles.py pack
ls assets/w | wc -l; du -sh assets/w
