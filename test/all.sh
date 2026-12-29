#!/bin/bash
# The whole regression set, one test after another, one browser at a time. PORT=8163 test/all.sh [name ...]
# On a phone picture: start a second server that forces it, FORCE='{"q":"phone"}' node test/serve.mjs . 8173, and run PORT=8173 test/all.sh (add "noext":1 for a chip without the optional extensions)
# One line per test: name, pass or fail, seconds. What each test printed is kept in ${OUT:-/tmp/strom-all}/NAME.log. Exit code: the number of tests that failed.
cd "$(dirname "$0")/.." || exit 99; export PORT="${PORT:-8163}"; OUT="${OUT:-/tmp/strom-all}"; mkdir -p "$OUT"; LOCK="${LOCK:-/tmp/browser.lock}"; bad=0
# a test fails if it ends with an error code, is killed by the clock, or prints an error of the page, a failed check or a lost browser
BADWORDS='^ERR|^FAIL|^CON |^ *FAIL |TimeoutError|Timeout [0-9]+ms exceeded|browser has been closed|Target closed|TypeError|ReferenceError|errors [1-9]|failed checks [1-9]|context lost|Context Lost'
run() { local name="$1"; shift; local log="$OUT/${name// /_}.log" t0=$SECONDS; flock "$LOCK" timeout 550 "$@" > "$log" 2>&1; local rc=$? s=$((SECONDS - t0)) why=""
  if [ $rc -eq 124 ]; then why="ran out of time"; elif [ $rc -ne 0 ]; then why="exit code $rc"; elif grep -Eq "$BADWORDS" "$log"; then why="$(grep -E -m1 "$BADWORDS" "$log" | cut -c1-90)"; fi
  if [ -n "$why" ]; then bad=$((bad + 1)); printf '%-18s FAIL %4ss  %s\n' "$name" "$s" "$why"; else printf '%-18s pass %4ss\n' "$name" "$s"; fi; }
want() { [ ${#ONLY[@]} -eq 0 ] && return 0; for o in "${ONLY[@]}"; do [ "$o" = "$1" ] && return 0; done; return 1; }
ONLY=("$@")
want torture && run torture node test/torture.mjs
want freetouch && run "freetouch 844x390" node test/freetouch.mjs 844 390
want freetouch && run "freetouch 390x844" node test/freetouch.mjs 390 844
want title && run title node test/title.mjs
want watch && run watch node test/watch.mjs
want boss && run boss node test/boss.mjs
want taxi && run taxi node test/taxi.mjs
want foot && run foot node test/foot.mjs
want career && run career node test/career.mjs
want musicgame && run musicgame node test/musicgame.mjs
want audiostate && run "audiostate 1" node test/audiostate.mjs 1
want audiostate && run "audiostate 2" node test/audiostate.mjs 2
want mix && run mix node test/mix.mjs
want town && run town node test/town.mjs
want tilt && run tilt node test/tilt.mjs
want crash && run crash node test/crash.mjs
want handle && CHECK=1 run handle node test/handle.mjs
want life && run life node test/life.mjs
want diag && run diag node test/diag.mjs
echo "$bad failed"; exit $bad
