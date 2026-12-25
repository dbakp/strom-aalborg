#!/bin/bash
# the 14 judging views and the landmark views of the architecture pass. test/bviews.sh ROUND [light] [set: v|l|all] [Q]
R=$1; L=${2:-4}; S=${3:-all}; export Q=${4:-mid}; export PORT=${PORT:-8164}
V="-84,277,25|6,-30,-67|-4,89,21|-318,-127,-164|-140,400,15|-40,180,-40|-568,518,21|-903,-332,-70|797,922,86|544,320,116|-1359,578,-130|-143,-509,205,h=4|-1062,913,50,h=45,p=-.1|300,1100,0,h=3"
LM="-194,1000,0,h=14,p=-.1|-100,880,-80,h=10|268,150,0,h=10|760,330,-70,h=8|540,470,60,h=10|-160,320,0,h=10|240,90,-70,h=8|-30,200,-50,h=6|-982,900,0,h=8|-1062,980,0,h=10,p=.25|-40,300,60,h=12|-75,250,0,h=8|-330,-200,20,h=8|-560,-560,60,h=6"
[ $S != l ] && flock /tmp/browser2.lock timeout 550 node test/spot.mjs build/r${R}_v "$(echo "$V" | sed "s/|/,light=$L|/g"),light=$L" 960 540
[ $S != v ] && flock /tmp/browser2.lock timeout 550 node test/spot.mjs build/r${R}_l "$(echo "$LM" | sed "s/|/,light=$L|/g"),light=$L" 960 540
