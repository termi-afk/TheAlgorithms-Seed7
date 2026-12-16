"""Translate Brainfuck to COW (used to make the example programs).

Usage: python bf2cow.py < in.bf > out.cow   ("!" prints a number: OOM)
       python bf2cow.py --text "some text" > out.cow   (naive printer)
"""
import sys

BF = {"+": "MoO", "-": "MOo", ">": "moO", "<": "mOo",
      "[": "MOO", "]": "moo", ".": "Moo", ",": "OOO Moo",
      "!": "OOM"}


def wrap(words, width=12):
    return "\n".join(" ".join(words[i:i + width])
                     for i in range(0, len(words), width)) + "\n"


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--text":
        words = []
        for ch in sys.argv[2]:
            words += ["OOO"] + ["MoO"] * ord(ch) + ["Moo"]
    else:
        words = [BF[c] for c in sys.stdin.read() if c in BF]
    sys.stdout.write(wrap(words))
