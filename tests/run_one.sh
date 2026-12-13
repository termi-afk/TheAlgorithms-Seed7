#!/usr/bin/env bash
# Compile and run one self-testing Seed7 program.
# Usage: run_one.sh <repo-root> <s7c> <source-file>
# Environment: COMPILE_TIMEOUT, RUN_TIMEOUT (seconds, default 300).
set -u
root=$1
s7c=$2
source_file=$3
dir=$(dirname "$source_file")
base=$(basename "$source_file" .sd7)
rel=${source_file#"$root"/}
compile_timeout=${COMPILE_TIMEOUT:-300}
run_timeout=${RUN_TIMEOUT:-300}

cd "$dir" || { echo "FAIL $rel (cd)"; exit 1; }

rm -f "$base.exe" "$base"
timeout "$compile_timeout" "$s7c" -l "$root/lib" "$base.sd7" >"$base.build.log" 2>&1
compile_status=$?
if [ "$compile_status" -eq 124 ]; then
  echo "FAIL $rel (compile timeout after ${compile_timeout}s)"
  exit 1
fi
if [ "$compile_status" -ne 0 ] || grep -q 'errors found' "$base.build.log" ||
   { [ ! -x "$base.exe" ] && [ ! -x "$base" ]; }; then
  echo "FAIL $rel (compile)"
  grep -m 3 '\*\*\*' "$base.build.log" >&2 || tail -3 "$base.build.log" >&2
  exit 1
fi

exe="./$base.exe"
if [ ! -x "$exe" ]; then
  exe="./$base"
fi
output=$(timeout "$run_timeout" "$exe" 2>&1)
status=$?
if [ "$status" -eq 124 ]; then
  echo "FAIL $rel (run timeout after ${run_timeout}s)"
  exit 1
fi
if [ "$status" -eq 0 ] && printf '%s\n' "$output" | grep -q '^PASS '; then
  echo "PASS $rel"
else
  echo "FAIL $rel (run, status $status)"
  printf '%s\n' "$output" | tail -6 >&2
  exit 1
fi
