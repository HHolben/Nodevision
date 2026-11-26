#!/bin/sh
# Nodevision/scripts/p7-remediation-regressions.sh
# Run the retained P7 audit inventory using each test's designated direct-test loader and report every nonzero exit.
set -u
inventory=${1:-docs/nodevision-p7-final-direct-tests.log}
if [ ! -f "$inventory" ]; then
  printf 'Missing P7 inventory: %s\n' "$inventory" >&2
  exit 2
fi
list=$(mktemp "${TMPDIR:-/tmp}/nodevision-p7-tests.XXXXXXXX")
trap 'rm -f "$list"' EXIT HUP INT TERM
awk '/^TEST / {sub(/^TEST /, ""); print}' "$inventory" > "$list"
if [ ! -s "$list" ]; then
  printf '%s\n' 'No test files in inventory.' >&2
  exit 2
fi
failures=0
count=0
while IFS= read -r file; do
  count=$((count + 1))
  if sh scripts/run-direct-tests.sh "$file"; then
    :
  else
    status=$?
    printf 'FAILED %s exit=%s\n' "$file" "$status"
    failures=$((failures + 1))
  fi
done < "$list"
printf '\nTEST FILES %s; FAILURE COUNT %s\n' "$count" "$failures"
[ "$failures" -eq 0 ]
