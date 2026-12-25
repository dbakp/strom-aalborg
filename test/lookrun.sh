#!/bin/bash
# the fixed car look set on one tier: test/lookrun.sh NAME Q [port|land]   (PORT from env)
N=$1; Q=${2:-phone}; O=${3:-port}; if [ "$O" = land ]; then W=666; H=402; else W=402; H=666; fi; if [ "${Q#phone}" = "$Q" ]; then if [ "$O" = land ]; then W=1332; H=804; else W=804; H=1332; fi; fi
L() { flock /tmp/browser2.lock timeout 550 node test/carlook.mjs "$@" 2>&1 | grep -v "^[a-z]* [a-z]* [a-z0-9]* calls" ; }
if [ "$O" = land ]; then Q=$Q IDS=lyn,fjord GAR=1 L $N-$Q-land $W $H; Q=$Q LIGHTS=none RACE=1 L $N-$Q-land $W $H; else
Q=$Q IDS=lyn,klit GAR=1 L $N-$Q $W $H; Q=$Q IDS=fjord,rav GAR=1 L $N-$Q $W $H; Q=$Q IDS=storm GAR=1 STREET=1 L $N-$Q $W $H; Q=$Q LIGHTS=none RACE=2 L $N-$Q $W $H; fi
