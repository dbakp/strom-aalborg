#!/bin/bash
# look.sh name "q1|q2|q3|q4" [w h]
cd /home/claude/ev; IFS='|' read -ra Q <<< "$2"; o=();for i in "${!Q[@]}";do o+=("shots/$1$i.jpg");done; l=$(IFS=,;echo "${o[*]}"); node test/shot.mjs $l "$2" ${3:-1280} ${4:-720} 2>&1 | grep -v "GL Driver" | cut -c1-900; python3 test/sheet.py shots/$1.jpg 1000 "${o[@]}"
