#!/bin/bash
# the fixed views of the street level pass. test/face.sh ROUND [set: street|foot|road|lm|all] [light] [Q] [w h]   stills in shots/face/ROUND-SET-LIGHT-name.jpg
R=$1; S=${2:-street}; L=${3:-4}; export Q=${4:-phoneHigh} PORT=${PORT:-8177}; W=${5:-828}; H=${6:-1800}
street="65,382,25,id=lane|-262,62,103,id=shop|-840,210,10,id=flats|-1525,89,67,id=villa|-805,-434,121,id=harbour|-150,172,10,id=square"
foot="60,371,-40,h=1.65,id=f1|-52,93,30,h=1.65,id=f2|-838,214,80,h=1.65,id=f3"
road="-789,-5,102,c=1,id=r1|-342,188,100,c=1,id=r2|-24,163,207,c=1,id=r3"
lm="526,420,77,h=2.2,f=70,p=0.16,id=nordkraft|211,132,35,h=2.2,f=70,p=0.05,id=utzon|-226,219,102,h=2.2,f=70,p=0.25,id=budolfi|221,63,277,h=2.2,f=70,p=0.05,id=slot|-19,137,227,h=2.2,f=70,p=0.2,id=stenhus|745,346,308,h=2.2,f=70,p=0.12,id=musikkens|-892,847,279,h=2.2,f=70,p=0.03,id=kunsten|-1150,884,108,h=2.2,f=70,p=0.2,id=tower|-35,188,131,h=2.2,f=70,p=0.12,id=salling|-31,210,291,h=2.2,f=70,p=0.1,id=raadhus|-215,-262,-5,h=2.2,f=70,p=0.05,id=bridge|-204,997,5,h=2.2,f=70,p=0.05,id=kennedy"
V=${!S}; V=$(echo "$V" | sed "s/|/,light=$L|/g"),light=$L
[ -n "$ONLY" ] && V=$(echo "$V" | tr '|' '\n' | grep -E "id=($ONLY)," | paste -sd'|')
mkdir -p shots/face; flock /tmp/browser.lock timeout 550 node test/lookset.mjs face/$R-$S-$L- "$V" $W $H
