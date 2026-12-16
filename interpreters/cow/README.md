# COW interpreter

[COW](https://esolangs.org/wiki/COW) is an esoteric language with twelve
instructions spelled with `m`, `M`, `o` and `O`. This directory runs COW
programs **unchanged** with Seed7: there is no hand-written COW parser.
`cow.s7i` declares the instructions as Seed7 grammar with `$ syntax`, and
Seed7's own parser reads the program.

**[Try it in the browser](https://termi-afk.github.io/TheAlgorithms-Seed7/#interpreters/cow/cow.sd7)**:
choose an example or type a program, then step through every executed
instruction while the memory, register and output update.

## Usage

```sh
s7c -l ../../lib cow.sd7
./cow examples/hello.cow                       # prints Hello World!
./cow --input examples/echo.input examples/echo.cow
./cow --trace trace.txt --limit 100000 program.cow
./cow                                          # self-test: PASS cow (N checks)
```

| Option | Meaning |
| --- | --- |
| `--input file` | Read program input from a file instead of standard input |
| `--trace file` | Write one line per executed instruction (see below) |
| `--limit n` | Stop after `n` instructions |
| `--lib dir` | Another directory with the Seed7 standard library |

## How it works

Every COW instruction is a plain identifier, so the Seed7 scanner reads a
COW program as it is. A program is a sequence of instructions without
separators, so `cow.s7i` declares each instruction twice: as a constant for
the first instruction, and as a postfix operator whose left operand is the
program read so far. `MOO … moo` is a bracket syntax around the loop body,
so Seed7 matches the loops:

```seed7
$ syntax expr: .().MoO           is -> 20;    # every later MoO
$ syntax expr: .MOO.().moo       is -> 20;    # a loop at the start
$ syntax expr: .().MOO.().moo    is -> 20;    # a later loop

const proc: MoO is func begin cowDo(cowIncrement); end func;
const proc: (in proc: before) MoO is func begin before; cowDo(cowIncrement); end func;
const proc: MOO (in proc: body) moo is func begin cowLoop(body); end func;
```

`cow.sd7` reads the program file and, in memory, wraps the text in a
`main` function that includes `cow.s7i`. Then it calls `parseStri` and
`execute` from Seed7's runtime library. The header stays on the first line,
so parse errors report the line and column in the COW file:

```text
program.cow(2):10: not a COW instruction: "hello"
```

Seed7 comments (`#` to the end of the line, and `(* … *)`) are allowed in a
COW file because the scanner skips them. Any other word is an error.

The Seed7 interpreter evaluates nested calls recursively, and a run of `n`
instructions nests `n` calls. Browsers allow only a few thousand levels, so
`cow.sd7` turns one space or tab between two instructions of the same loop
body into `;` after every chunk of instructions. Lines, columns and the
order of execution stay the same, and the nesting depth grows with the
square root of the program length. A program of 371,000 instructions
runs both natively and in the WebAssembly build.

## Semantics

Memory blocks start at 0 and the tape grows to the right. Moving left of
the first block stops the program with an error. `Moo` reads a character
when the current block is 0 (end of input gives -1) and prints it
otherwise. `OOM` prints the number followed by a line break, and `oom`
reads a line as a number (0 if it is not one). `mOO` runs the instruction
whose opcode is in the current block. Opcode 3 or an invalid opcode ends
the program. The loop instructions 0 and 7 are an error, because the loops
are compiled into structure.

## Trace format

With `--trace`, every executed instruction writes

```text
<instruction index> <pointer> <current block> <register or ->
```

with the state after the instruction. Pointers count from 1. An
instruction changes at most the current block, so these lines rebuild the
whole memory at any step. The last line is
`end <steps> <done|limit|error> <message>`. The explorer uses this trace
for its step view.

## Examples

| Program | Instructions | Executed | Output |
| --- | ---: | ---: | --- |
| `comments.cow` | 4 | 4 | `3` |
| `echo.cow` (with `echo.input`) | 8 | 17 | counts down from the input, echoes a character |
| `countdown.cow` | 14 | 51 | 10 to 1 |
| `register.cow` | 18 | 18 | `5`, `7` |
| `fibonacci.cow` | 53 | 37,960 | the first 15 Fibonacci numbers |
| `squares.cow` | 87 | 75,961 | the squares of 1 to 20 |
| `hello.cow` | 106 | 986 | `Hello World!` |
| `sentence.cow` | 3,960 | 3,960 | a sentence, one character at a time |

Each `.expected` file holds the expected output. Running `cow` without
arguments checks every example against it, along with parse errors, traces,
the step limit and runtime errors.

`tools/reference_cow.py` is an independent, flat COW interpreter in Python
that produced the `.expected` files. `tools/bf2cow.py` translates Brainfuck
to COW, with `!` for `OOM`, and generated the larger examples:

```sh
for f in examples/*.cow; do
  input=${f%.cow}.input; [ -f "$input" ] || input=/dev/null
  python tools/reference_cow.py "$f" < "$input" | diff - "${f%.cow}.expected" || echo "differs: $f"
done
```
