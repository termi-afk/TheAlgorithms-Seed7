# TheAlgorithms – Seed7

[![Seed7 CI](https://github.com/termi-afk/TheAlgorithms-Seed7/actions/workflows/ci.yml/badge.svg)](https://github.com/termi-afk/TheAlgorithms-Seed7/actions/workflows/ci.yml)

A [Seed7](https://seed7.net/) port of the algorithms and data structures from
[TheAlgorithms/Python](https://github.com/TheAlgorithms/Python).

Every program is standalone and self-testing. It implements one algorithm,
reuses the examples and edge cases from the upstream Python doctests as
assertions, prints `PASS <name>` and exits with status 0 on success. A failing
check prints the violated expectation and exits with status 1, so the suite is
usable in CI without any test framework.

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
| `other/` | Small classics that fit no other category |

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
