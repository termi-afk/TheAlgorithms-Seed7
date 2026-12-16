# TheAlgorithms – Seed7

[![Seed7 CI](https://github.com/termi-afk/TheAlgorithms-Seed7/actions/workflows/ci.yml/badge.svg)](https://github.com/termi-afk/TheAlgorithms-Seed7/actions/workflows/ci.yml)

A [Seed7](https://seed7.net/) port of the algorithms and data structures from
[TheAlgorithms/Python](https://github.com/TheAlgorithms/Python).

**[Browse and debug the algorithms in your browser](https://termi-afk.github.io/TheAlgorithms-Seed7/)**

Choose **Run & debug** to execute a program's examples locally with Seed7
in WebAssembly. Step forward or backward with the arrow keys, click a line
number to set a breakpoint, and use F8 to continue. Play (or Space) runs
the steps automatically at 2 to 2,000 steps per second. The debugger shows the
call stack, variables and full program output. The four network examples
use local fixtures. Their source links open the original implementations.

The [COW interpreter](interpreters/cow/) has its own page: pick an example
or type a COW program, then step through every instruction it executes
while the memory, register and output update.

The timeline grows while the example runs. After it finishes, enter any
step number or press End to jump to the last step. The debugger replays
the program with the same random seed to load distant steps. Long jumps
can take about as long as running the program to that point.
[GitHub Actions](.github/workflows/pages.yml) publishes the catalog on
pushes to `main` and `master`. See [the build instructions](web/BUILD.md).

Every program is standalone and self-testing. It implements one algorithm,
reuses the examples and edge cases from the upstream Python doctests as
assertions, prints `PASS <name>` and exits with status 0 on success. A failing
check prints the violated expectation and exits with status 1, so the suite is
usable in CI without any test framework.

## Status

1,297 programs cover the upstream algorithms: sorts, searches, data
structures, graphs, maths, strings, dynamic programming, greedy algorithms,
backtracking, bit manipulation, ciphers, conversions, hashes, matrices,
geometry, divide and conquer, scheduling, physics, electronics, finance,
machine learning, neural networks, image kernels, Project Euler and more.

1,246 of the 1,296 non-boilerplate upstream modules have a same-name port. The
two remaining modules are not algorithms: a terminal progress-bar formatter
and a Python callable-composition idiom (`other/`). Network modules port their
request-building/response-parsing or chunk-protocol cores; transport is left
to the caller. `PORTING.md` contains the per-category table.

## Requirements

Seed7 3.5.10 or newer, with `s7c` on `PATH`. Nothing else is required: the
programs use only the Seed7 standard library.

## Run the tests

```sh
./tests/run_all.sh            # compile and run every program
JOBS=8 ./tests/run_all.sh     # compile with 8 parallel jobs
S7C=/c/seed7/bin/s7c.exe ./tests/run_all.sh
```

The suite prints one `PASS <path>` or `FAIL <path>` line per program and a
final summary. Any failure makes the script exit non-zero.

The pure quine in `other/quine.sd7` is excluded from the generic suite because
it prints its own source instead of a `PASS` line. It has a dedicated check:

```sh
./tests/test_quine.sh         # verifies stdout equals the source byte for byte
```

The four network programs (TCP file send/receive and the two HTTP clients) are
excluded from the generic suite because they talk to real sockets. A separate
integration test starts local test servers and bounds every call with a timeout:

```sh
./tests/test_network.sh       # real TCP + HTTP against local test servers
```

CI runs the suite, the quine check and the network integration test as separate
steps, each with its own timeout. Per-program compilation and execution are
also bounded by `COMPILE_TIMEOUT` and `RUN_TIMEOUT` (default 300s).

To build and run a single program:

```sh
s7c -l lib sorts/quick_sort.sd7
./sorts/quick_sort.exe        # prints: PASS quick_sort (7 checks)
```

The executable is written next to its source file, and `-l lib` makes the
shared assertion module available to the include statement.

## Layout

| Directory | Contents |
| --- | --- |
| `lib/` | Shared test assertions (`test.s7i`), not a program |
| `sorts/` | Comparison, distribution and hybrid sorting algorithms |
| `searches/` | Linear, binary, interpolation, exponential and other searches |
| `data_structures/` | Arrays, lists, stacks, queues, trees, heaps, hash tables, disjoint sets, tries |
| `graphs/` | Traversals, shortest paths, spanning trees, connectivity, topological order |
| `maths/` | Number theory, combinatorics and integer arithmetic |
| `strings/` | Matching, distances, palindromes, anagrams and text utilities |
| `dynamic_programming/` | Classic DP recurrences and tabulations |
| `greedy_methods/` | Greedy selection, scheduling and coding problems |
| `backtracking/` | Constraint search: queens, sudoku, permutations, mazes |
| `bit_manipulation/` | Bit tricks and representations |
| `ciphers/` | Classical and encoding ciphers |
| `conversions/` | Radix, numeral and unit conversions |
| `hashes/` | Non-cryptographic checksums and hash functions |
| `matrix/`, `linear_algebra/`, `geometry/` | Matrix operations, decompositions and geometry |
| `divide_and_conquer/` | Divide-and-conquer algorithms beyond sorting |
| `scheduling/`, `knapsack/`, `networking_flow/` | Classic optimisation problems |
| `boolean_algebra/`, `cellular_automata/`, `data_compression/` | Discrete and encoded computations |
| `physics/`, `electronics/`, `financial/`, `blockchain/` | Applied formulas and simulations |
| `machine_learning/`, `neural_network/` | Numerical cores and activation/optimiser functions |
| `web_programming/`, `file_transfer/` | HTTP clients and chunked TCP file transfer, integration-tested |
| `project_euler/` | Self-contained solutions to the first 100 Project Euler problems at `HEAD` |
| `other/` | Small classics that fit no other category |
| `interpreters/` | A COW interpreter built from Seed7's extensible syntax, not an upstream port |

`PORTING.md` tracks upstream coverage and `DIRECTORY.md` lists every ported
program.

## Porting conventions

* One upstream Python module maps to one `snake_case.sd7` program.
* The algorithm is a named `func` or `proc`; `main` contains only checks, so the
  implementation is easy to lift into a library.
* Arrays are 1-based in Seed7; the ports use idiomatic Seed7 indexing rather
  than emulating Python's zero-based slices.
* Tests are adapted from the upstream doctests, including empty input,
  duplicates and single-element edge cases where the upstream module covers
  them.
* The ports avoid third-party libraries, global mutable state and I/O beyond
  the final report.

## License

MIT, following TheAlgorithms/Python. See [LICENSE.md](LICENSE.md).

The debugger and build tools are adapted from
[Josef H.B. Schneider’s aoc2026](https://github.com/J0s3f/aoc2026/tree/e939e10b844bb1a74244e982eb3f026f4e5db8e1)
under the [MIT license](web/LICENSE-stepper.txt). The site distributes
Thomas Mertes’ Seed7 interpreter under GPL-2.0-or-later and the runtime
library under LGPL-2.1-or-later. The [corresponding modified source and build scripts](https://termi-afk.github.io/TheAlgorithms-Seed7/s7/seed7-source.tar.gz)
are packaged with each deployment.
