#!/usr/bin/env bash
# Integration test for the real network code paths.
# Starts a Seed7 TCP file server and a local HTTP fixture server,
# then exercises send_file/receive_file, crawl_google_results and
# instagram_video. Every external program call is bounded by
# NET_TIMEOUT seconds.
set -u
root=$(cd "$(dirname "$0")/.." && pwd)
s7c=${S7C:-s7c}
net_timeout=${NET_TIMEOUT:-60}
python_bin=${PYTHON:-}
if [ -z "$python_bin" ]; then
  if command -v python3 >/dev/null 2>&1; then
    python_bin=python3
  else
    python_bin=python
  fi
fi

server_pid=""
http_pid=""
cleanup() {
  [ -n "$server_pid" ] && kill "$server_pid" 2>/dev/null
  [ -n "$http_pid" ] && kill "$http_pid" 2>/dev/null
  rm -f "$root/file_transfer/_net_payload.bin" \
        "$root/file_transfer/_net_received.bin" \
        "$root/web_programming/_net_video.mp4" \
        "$root/_net_links.txt" "$root/_net_server.log" "$root/_net_http.log"
}
trap cleanup EXIT

free_port() {
  "$python_bin" - <<'PY'
import socket
s = socket.socket()
s.bind(("127.0.0.1", 0))
print(s.getsockname()[1])
s.close()
PY
}

build() {
  local file=$1 dir base
  dir=$(dirname "$file")
  base=$(basename "$file" .sd7)
  ( cd "$root/$dir" || exit 1
    rm -f "$base.exe" "$base"
    timeout "$net_timeout" "$s7c" -l "$root/lib" "$base.sd7" >"$base.build.log" 2>&1
    status=$?
    if [ "$status" -eq 124 ]; then echo "FAIL $file (compile timeout)"; exit 1; fi
    if [ "$status" -ne 0 ] || grep -q 'errors found' "$base.build.log" ||
       { [ ! -x "$base.exe" ] && [ ! -x "$base" ]; }; then
      echo "FAIL $file (compile)"
      grep -m 3 '\*\*\*' "$base.build.log" >&2 || tail -3 "$base.build.log" >&2
      exit 1
    fi
  )
}

# Run a built program from its directory; Seed7 appends .exe on Windows only.
run_in() {
  local dir=$1 base=$2
  shift 2
  ( cd "$root/$dir" || exit 1
    exe="./$base.exe"
    [ -x "$exe" ] || exe="./$base"
    timeout "$net_timeout" "$exe" "$@"
  )
}

build file_transfer/send_file.sd7
build file_transfer/receive_file.sd7
build web_programming/crawl_google_results.sd7
build web_programming/instagram_video.sd7

# ---- TCP file transfer -------------------------------------------------
"$python_bin" - "$root/file_transfer/_net_payload.bin" <<'PY'
import sys
from pathlib import Path
Path(sys.argv[1]).write_bytes(bytes(range(256)) * 20)
PY
tcp_port=$(free_port | tr -d '\r\n')
run_in file_transfer send_file _net_payload.bin "$tcp_port" 1 \
  >"$root/_net_server.log" 2>&1 &
server_pid=$!
sleep 1
client_status=1
for _ in 1 2 3 4 5; do
  if run_in file_transfer receive_file 127.0.0.1 "$tcp_port" _net_received.bin; then
    client_status=0
    break
  fi
  sleep 1
done
wait "$server_pid"; server_status=$?
server_pid=""
if [ "$client_status" -ne 0 ] || [ "$server_status" -ne 0 ]; then
  echo "FAIL network: file_transfer (client=$client_status server=$server_status)"
  cat "$root/_net_server.log" >&2
  exit 1
fi
if ! cmp -s "$root/file_transfer/_net_payload.bin" "$root/file_transfer/_net_received.bin"; then
  echo "FAIL network: file_transfer (received bytes differ)"
  exit 1
fi
echo "PASS network: file_transfer (5120 bytes over TCP)"

# ---- HTTP behavior -----------------------------------------------------
http_port=$(free_port | tr -d '\r\n')
"$python_bin" "$root/tests/network_test_server.py" "$http_port" >"$root/_net_http.log" 2>&1 &
http_pid=$!
sleep 1

if ! run_in web_programming crawl_google_results "seed7" \
       "http://127.0.0.1:$http_port/search?q=" >"$root/_net_links.txt"; then
  echo "FAIL network: crawl_google_results (request failed)"
  cat "$root/_net_http.log" >&2
  exit 1
fi
if ! grep -qx 'https://google.com/url?q=one' "$root/_net_links.txt" ||
   ! grep -qx 'https://maps.example' "$root/_net_links.txt" ||
   [ "$(wc -l < "$root/_net_links.txt")" -ne 5 ]; then
  echo "FAIL network: crawl_google_results (unexpected links)"
  cat "$root/_net_links.txt" >&2
  exit 1
fi
echo "PASS network: crawl_google_results (HTTP fixture)"

if ! run_in web_programming instagram_video \
       "https://www.instagram.com/reel/example/" \
       "http://127.0.0.1:$http_port/api?url=" _net_video.mp4; then
  echo "FAIL network: instagram_video (request failed)"
  cat "$root/_net_http.log" >&2
  exit 1
fi
"$python_bin" - "$root/web_programming/_net_video.mp4" <<'PY'
import sys
from pathlib import Path
expected = bytes(range(256)) * 20
actual = Path(sys.argv[1]).read_bytes()
raise SystemExit(0 if actual == expected else 1)
PY
if [ $? -ne 0 ]; then
  echo "FAIL network: instagram_video (video bytes differ)"
  exit 1
fi
echo "PASS network: instagram_video (two-step HTTP fetch)"

kill "$http_pid" 2>/dev/null
http_pid=""
echo "PASS network integration"
