#!/bin/sh
# Nodevision/scripts/run-direct-tests.sh
# Execute Node test files directly in separate shell children when Node child-process orchestration is unavailable.
set -eu
if [ "$#" -eq 0 ]; then
  printf '%s\n' 'Provide one or more Node test files.' >&2
  exit 2
fi
for test_file do
  printf '\n%s\n' "TEST $test_file"
  case "$test_file" in
    */CSVEditorLatency.test.mjs)
      timeout -k 5s 60s node --experimental-loader ./scripts/csv-editor-test-loader.mjs "$test_file" ;;
    *)
      timeout -k 5s 60s node --import ./scripts/register-browser-test-imports.mjs "$test_file" ;;
  esac
done
