#!/bin/sh
# Runs TLC on each configuration in tla/cfg and compares the result with the expected result.
# Needs java and tla2tools.jar (TLA_JAR, default ~/.local/share/tla/tla2tools.jar).
# Usage: sh tla/run.sh [NAME ...]   (no NAME: all configurations)
# Exit code 0: each result is as expected. Exit code 1: one or more results are not.
set -u
here=$(cd "$(dirname "$0")" && pwd)
jar=${TLA_JAR:-$HOME/.local/share/tla/tla2tools.jar}
out=${TLA_OUT:-${TMPDIR:-/tmp}/yarn-dye-tla}
mkdir -p "$out"

# Expected result of each configuration: pass, or the name of the first property that fails.
expect() {
  case $1 in
    asbuilt-goodclock) echo pass ;;                # as built, phone clocks right: no error
    asbuilt-samems) echo NoLocalRollback ;;        # real bug 1: an edit in the same ms as the last change time
    asbuilt-skew) echo NoLostAck ;;                # real bug 2: a phone with a slow clock
    fixed) echo pass ;;                            # FixStamp: max(clock, old t + 1), safety only
    fixed-live) echo pass ;;                       # FixStamp, liveness on a smaller model
    bounded) echo Converge ;;                      # real bug 3: bounded upload after a clock step back
    bounded-fixed) echo pass ;;                    # FixBounded: also send what changed since the last sync
    bug-nowhere) echo NoLostAck ;;                 # planted
    bug-stalemerge) echo NoLocalRollback ;;        # planted
    bug-notombstone) echo NoResurrect ;;           # planted
    *) echo unknown ;;
  esac
}

names=${*:-$(for f in "$here"/cfg/*.cfg; do basename "$f" .cfg; done)}
bad=0
for n in $names; do
  dir="$out/$n"
  rm -rf "$dir" && mkdir -p "$dir"
  cp "$here/YarnDyeSync.tla" "$dir/"
  (cd "$dir" && java -XX:+UseParallelGC -Xmx"${TLA_XMX:-1g}" -XX:MaxDirectMemorySize="${TLA_DIRECT:-512m}" -cp "$jar" tlc2.TLC -workers "${TLA_WORKERS:-2}" -deadlock \
    -config "$here/cfg/$n.cfg" YarnDyeSync >tlc.log 2>&1)
  log="$dir/tlc.log"
  if grep -q 'No error has been found' "$log"; then
    got=pass
  else
    got=$(grep -oE 'Invariant [A-Za-z]+ is violated|Action property [A-Za-z]+ is violated|Temporal propert(y|ies) [A-Za-z ]*violated' "$log" | head -1)
    case $got in
      Invariant*) got=$(echo "$got" | awk '{print $2}') ;;
      "Action property"*) got=$(echo "$got" | awk '{print $3}') ;;
      Temporal*) got=Converge ;;
      *) got="error (see $log)" ;;
    esac
  fi
  states=$(grep -oE '[0-9,]+ distinct states found' "$log" | tail -1)
  want=$(expect "$n")
  if [ "$got" = "$want" ]; then mark=ok; else
    mark=UNEXPECTED
    bad=1
  fi
  printf '%-16s expected %-16s got %-16s %s  %s\n' "$n" "$want" "$got" "$mark" "$states"
done
exit $bad
