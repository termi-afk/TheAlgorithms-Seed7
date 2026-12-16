"""Independent flat COW interpreter, used only to cross-check cow.sd7.

Follows the usual COW semantics: MOO jumps past its matching moo when the
current cell is 0, moo jumps back to its matching MOO.  Non-instruction
words are ignored, as in the original COW implementation, and Seed7
comments are removed first, as the Seed7 scanner does.
"""
import sys

OPS = ["moo", "mOo", "moO", "mOO", "Moo", "MOo", "MoO", "MOO",
       "OOO", "MMM", "OOM", "oom"]


def strip_comments(src):
    out, i, depth = [], 0, 0
    while i < len(src):
        if depth == 0 and src[i] == "#":
            while i < len(src) and src[i] != "\n":
                i += 1
        elif src.startswith("(*", i):
            depth, i = depth + 1, i + 2
        elif depth and src.startswith("*)", i):
            depth, i = depth - 1, i + 2
        else:
            out.append(src[i] if depth == 0 else " ")
            i += 1
    return "".join(out)


def run(src, stdin, stdout):
    src = strip_comments(src)
    code = [OPS.index(w) for w in src.split() if w in OPS]
    match, stack = {}, []
    for i, op in enumerate(code):
        if op == 7:
            stack.append(i)
        elif op == 0:
            j = stack.pop()
            match[i], match[j] = j, i
    mem, ptr, reg, pc = [0], 0, None, 0

    def exec_op(op):
        nonlocal ptr, reg, pc
        if op == 0:
            pc = match[pc] - 1          # loop back to MOO, which re-checks
        elif op == 1:
            ptr -= 1
        elif op == 2:
            ptr += 1
            if ptr == len(mem):
                mem.append(0)
        elif op == 3:
            if mem[ptr] in (0, 3, 7) or not 0 <= mem[ptr] <= 11:
                return False
            return exec_op(mem[ptr])
        elif op == 4:
            if mem[ptr] == 0:
                c = stdin.read(1)
                mem[ptr] = ord(c) if c else -1
            else:
                stdout.write(chr(mem[ptr] % 256))
        elif op == 5:
            mem[ptr] -= 1
        elif op == 6:
            mem[ptr] += 1
        elif op == 7:
            if mem[ptr] == 0:
                pc = match[pc]
        elif op == 8:
            mem[ptr] = 0
        elif op == 9:
            if reg is None:
                reg = mem[ptr]
            else:
                mem[ptr], reg = reg, None
        elif op == 10:
            stdout.write(f"{mem[ptr]}\n")
        elif op == 11:
            try:
                mem[ptr] = int(stdin.readline().strip())
            except ValueError:
                mem[ptr] = 0
        return True

    while pc < len(code):
        if not exec_op(code[pc]):
            break
        pc += 1


if __name__ == "__main__":
    sys.stdout.reconfigure(newline="\n")
    with open(sys.argv[1]) as f:
        run(f.read(), sys.stdin, sys.stdout)
