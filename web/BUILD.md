# Building the Seed7 browser interpreter

The interpreter is copyright Thomas Mertes and contributors, distributed
under GPL-2.0-or-later. The runtime library is LGPL-2.1-or-later. See
`seed7/COPYING`, `seed7/LGPL` and the notices in individual sources.
This software comes without warranty.

The step tracer, patcher, Emscripten setup, build script and debugger are
adapted from [Josef H.B. Schneider's aoc2026](https://github.com/J0s3f/aoc2026/tree/e939e10b844bb1a74244e982eb3f026f4e5db8e1)
under the [MIT license](LICENSE-stepper.txt). The build adds hooks in exec.c
and options in s7.c to count steps and record variable changes in a window.
The WebAssembly build of int_rtl.c uses a per-run seed so replays repeat
the original random sequence. This distribution
packages the modified interpreter under GPL-2.0-or-later. The standalone
algorithms and web interface retain their MIT licenses.

On Ubuntu 24.04 with Git, curl, make, GCC, Python 3 and Node.js installed,
run these commands from the extracted source archive or this web directory.

```bash
bash ci/install-emsdk.sh "$HOME/seed7-emsdk"
source "$HOME/seed7-emsdk/emsdk_env.sh"
bash ci/build-seed7.sh "$PWD/engine"
```

The archive includes the patched Seed7 tree, which you can edit and rebuild.
When run from the website repository, the script downloads Seed7 revision
`70619c2e6ba0316a919c4604d598820173c5c4e9` and applies the same patch.

To build and serve the full site from the repository root, run

```bash
python3 web/build.py --engine web/engine
python3 -m http.server --directory _site
```

Open http://localhost:8000/. The catalog is generated from tracked .sd7
files, including nested directories. Programs listed in `VIEWS` in build.py,
such as the COW interpreter, also ship the other tracked files of their
directory and get their own page. Start with an empty _site for release
builds. Only the generated site is uploaded to Pages.
