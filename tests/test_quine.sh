#!/usr/bin/env bash
# Dedicated check for the pure quine: its stdout must equal its source.
set -u
root=$(cd "$(dirname "$0")/.." && pwd)
s7c=${S7C:-s7c}
source_file="$root/other/quine.sd7"
dir=$(dirname "$source_file")
base=$(basename "$source_file" .sd7)

cd "$dir" || exit 1
rm -f "$base.exe" "$base"
if ! "$s7c" -l "$root/lib" "$base.sd7" >"$base.build.log" 2>&1 ||
   grep -q 'errors found' "$base.build.log" ||
   { [ ! -x "$base.exe" ] && [ ! -x "$base" ]; }; then
  echo "FAIL other/quine.sd7 (compile)"
  grep -m 3 '\*\*\*' "$base.build.log" >&2 || tail -3 "$base.build.log" >&2
  exit 1
fi

exe="./$base.exe"
if [ ! -x "$exe" ]; then
  exe="./$base"
fi
if "$exe" >"$base.out" 2>"$base.err" && cmp -s "$base.sd7" "$base.out"; then
  rm -f "$base.out" "$base.err"
  echo "PASS other/quine.sd7 (quine)"
else
  echo "FAIL other/quine.sd7 (quine output differs from source)"
  rm -f "$base.out" "$base.err"
  exit 1
fi
