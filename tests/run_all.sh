#!/usr/bin/env bash
# Build and run every self-testing Seed7 program in the repository.
# Environment: S7C (compiler), JOBS (parallel compilations).
set -u
root=$(cd "$(dirname "$0")/.." && pwd)
s7c=${S7C:-s7c}
jobs=${JOBS:-4}
results=$(mktemp)
trap 'rm -f "$results"' EXIT

mapfile -d '' sources < <(find "$root" -name '*.sd7' -not -path "$root/lib/*" -not -path "*/other/quine.sd7" \
    -not -path "$root/_site/*" -not -path "$root/.web-test/*" -not -path "$root/web/engine/*" \
    -not -path "*/file_transfer/send_file.sd7" \
    -not -path "*/file_transfer/receive_file.sd7" \
    -not -path "*/web_programming/crawl_google_results.sd7" \
    -not -path "*/web_programming/instagram_video.sd7" -print0 | sort -z)

printf 'Building and running %d programs with %d jobs\n' "${#sources[@]}" "$jobs"
printf '%s\0' "${sources[@]}" |
  xargs -0 -n1 -P "$jobs" bash "$root/tests/run_one.sh" "$root" "$s7c" >"$results"
status=$?

sort "$results"
passed=$(grep -c '^PASS ' "$results" || true)
failed=$(grep -c '^FAIL ' "$results" || true)
printf '\n%d passed, %d failed\n' "$passed" "$failed"
[ "$status" -eq 0 ] && [ "$failed" -eq 0 ]
