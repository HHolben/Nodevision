#!/bin/sh
# Nodevision/scripts/performance-regressions-direct.sh
# Run shared performance probes as independent shell children when Node cannot spawn subprocesses.
set -eu
output=${1:?Provide an output JSON path}
repetitions=${2:-2}
case "$repetitions" in 1|2|3|4|5|6|7|8|9|10) ;; *) printf '%s\n' 'Repetitions must be 1 to 10.' >&2; exit 2 ;; esac
temporary=$(mktemp -d "${TMPDIR:-/tmp}/nodevision-perf.XXXXXXXX")
trap 'rm -rf "$temporary"' EXIT HUP INT TERM
node scripts/performance-adapters.mjs > "$temporary/adapters"
iteration=1
while [ "$iteration" -le "$repetitions" ]; do
  if [ $((iteration % 2)) -eq 0 ]; then tac "$temporary/adapters" > "$temporary/order"; else cp "$temporary/adapters" "$temporary/order"; fi
  while IFS="$(printf '\t')" read -r name script; do
    prefix="$temporary/$iteration-$name"
    probe_status=0
    (ulimit -f 8192; timeout -k 5s 60s node "$script") > "$prefix.stdout" 2> "$prefix.stderr" || probe_status=$?
    printf '%s\n' "$probe_status" > "$prefix.status"
  done < "$temporary/order"
  iteration=$((iteration + 1))
done
node scripts/performance-collect-direct.mjs "$temporary" "$output" "$repetitions"
