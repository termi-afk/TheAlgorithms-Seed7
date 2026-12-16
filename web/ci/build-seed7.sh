#!/usr/bin/env bash
# Adapted from Josef H.B. Schneider's J0s3f/aoc2026 (MIT, see LICENSE-stepper.txt).
# Build the WebAssembly interpreter and package its corresponding source together.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
out=$(mkdir -p "$1" && cd "$1" && pwd)
seed7=70619c2e6ba0316a919c4604d598820173c5c4e9
work=$(mktemp -d)
cd "$work"
if [[ -d "$here/../seed7/src" ]]; then
  # The distributed source archive is already patched. Allow local modifications.
  cp -R "$here/../seed7" seed7
else
  mkdir seed7
  curl -fsSL --retry 3 "https://codeload.github.com/ThomasMertes/seed7/tar.gz/$seed7" |
    tar -xz --strip-components=1 -C seed7
  python3 "$here/seed7-stepper/apply.py" seed7/src
fi
cp -R "$here" ci
cp "$here/../LICENSE-stepper.txt" "$here/../BUILD.md" .
tar -czf "$out/seed7-source.tar.gz" seed7 ci LICENSE-stepper.txt BUILD.md
cp seed7/COPYING "$out/GPL.txt"
cp seed7/LGPL "$out/LGPL.txt"
cp -R seed7/lib "$out/lib"
cd seed7/src
cp mk_emccl.mak makefile
make depend
make
# Console programs need no interactive graphics or keyboard support. Relink without
# Asyncify and debug symbols to reduce both download size and browser stack usage.
strip_flags='s/(^| )-g( |$)/ /; s/ -gsource-map//; s/ -s ASYNCIFY_STACK_SIZE=[0-9]+//; s/ -s ASYNCIFY//'
ldflags=$(make -s --eval='web-ldflags: ; @echo $(LDFLAGS)' web-ldflags | sed -E "$strip_flags" | tr -d "'")
inputs=$(make -s --eval='web-inputs: ; @echo $(OBJ) $(ALL_S7_LIBS) $(ALL_SYSTEM_LIBS) --pre-js ../bin/$(SPECIAL_LIB)' web-inputs)
set -f  # the flags contain [...]
# shellcheck disable=SC2086
emcc -O3 $ldflags $inputs -o ../bin/s7step.js
cp ../bin/s7step.{js,wasm} "$out/"
