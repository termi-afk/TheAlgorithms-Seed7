"""Smoke-test the published interpreter, bundled library, trace and source archive."""

import json
from pathlib import Path
import struct
import subprocess
import tarfile
import tempfile

SITE = Path(__file__).resolve().parents[1] / "_site"
S7 = SITE / "s7"
catalog = json.loads((SITE / "catalog.json").read_text())
assert len(catalog) == len({p["path"] for p in catalog})
for item in catalog:
    assert item["title"] and (SITE / "src" / item["path"]).is_file(), item

with tarfile.open(S7 / "seed7-source.tar.gz") as archive:
    for name in ("seed7/src/s7step.c", "seed7/src/exec.c", "seed7/src/s7.c",
                 "ci/build-seed7.sh", "LICENSE-stepper.txt", "seed7/COPYING", "seed7/LGPL"):
        assert archive.getmember(name).size > 0, name
    assert b"s7step_onCall" in archive.extractfile("seed7/src/exec.c").read()

examples = ["sorts/bubble_sort.sd7", "searches/binary_search.sd7",
            "data_structures/sorted_linked_list.sd7", "other/quine.sd7"]
with tempfile.TemporaryDirectory() as work:
    root = Path(work)
    (root / "lib").mkdir()
    for name, text in json.loads((S7 / "lib.json").read_text()).items():
        (root / "lib" / name).write_text(text, encoding="utf-8")
    for item in catalog:
        if item["path"] not in examples and not item["fixture"]:
            continue
        source = (SITE / "src" / item["path"]).read_text(encoding="utf-8")
        (root / "main.sd7").write_text(source, encoding="utf-8", newline="\n")
        result = subprocess.run(
            ["node", str(S7 / "s7step.js"), "-q", "-l", "lib", "-y", "250000:trace",
             "-W", "0:3000", "main.sd7"], cwd=root, capture_output=True, timeout=30)
        assert not result.returncode, (item, result.stdout, result.stderr)
        if item["path"] == "other/quine.sd7":
            assert result.stdout == source.encode()
        elif not item["fixture"]:
            assert b"PASS " in result.stdout, (item, result.stdout)
        events = [json.loads(line) for line in (root / "trace").read_bytes().splitlines()]
        steps = sum(w >> 29 <= 2 for w, in struct.iter_unpack("<I", (root / "trace.bin").read_bytes()))
        assert events[-1]["t"] == "end" and events[-1]["steps"] == steps > 0, item
        assert any(e["t"] == "file" and e["src"] == source for e in events), item
        assert any(e["t"] == "s" and e["c"] for e in events), item
        print(item["path"], steps, "steps")

    def trace(path, window):
        source = (SITE / "src" / path).read_bytes()
        (root / "main.sd7").write_bytes(source)
        result = subprocess.run(
            ["node", str(S7 / "s7step.js"), "-q", "-l", "lib", "-y", "trace",
             "-W", window, "main.sd7"], cwd=root, capture_output=True, timeout=90)
        assert result.returncode == 0 and b"PASS " in result.stdout, result
        events = [json.loads(line) for line in (root / "trace").read_bytes().splitlines()]
        words = [w for w, in struct.iter_unpack("<I", (root / "trace.bin").read_bytes())]
        assert events[-1]["t"] == "end" and not events[-1]["limit"]
        return events, words

    # The full run must stay navigable without allocating a line table for
    # millions of steps. Replay across the final return into the main frame.
    euler = "project_euler/problem_010.sd7"
    events, words = trace(euler, "0:100:full")
    total = events[-1]["steps"]
    assert total > 5_000_000 and len(words) < 300
    events, words = trace(euler, f"{total - 5}:10:page")
    assert [e["n"] for e in events if e["t"] == "s"] == list(range(total - 5, total))
    assert any(e.get("rv") == 142913828922 for e in events)
    assert [w >> 29 for w in words[:2]] == [3, 3]  # main and sumOfPrimes
    assert words[-2] >> 29 == 4 and words[-1] >> 29 == 0
    print(euler, total, "steps, final window verified")

    # Compare searches across a window boundary to the complete small trace.
    bubble = "sorts/bubble_sort.sd7"
    events, words = trace(bubble, "0:3000:full")
    steps = [w for w in words if w >> 29 <= 2]
    line = next(w & 0xfffff for w in steps if w >> 29 == 0 and steps.count(w) >= 3)
    hits = [n for n, w in enumerate(steps) if w >> 29 == 0 and w & 0xfffff == line]
    for mode, expected in (("prev", hits[0]), ("next", hits[1])):
        events, words = trace(bubble, f"{hits[1]}:1:{mode}:-1,{line}")
        assert events[-1]["match"] == expected and not words, (mode, events[-1])

    # The COW interpreter runs its self-test and records an example trace.
    cow = next(item for item in catalog if item.get("view") == "cow")
    assert cow["examples"] and all(e["path"] in cow["files"] for e in cow["examples"]), cow
    for name in [cow["path"], *cow["files"]]:
        target = root / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes((SITE / "src" / name).read_bytes())

    def run_cow(*args):
        result = subprocess.run(["node", str(S7 / "s7step.js"), "-q", "-l", "lib", cow["path"],
                                 "--lib", "lib", *args], cwd=root, capture_output=True, timeout=120)
        assert result.returncode == 0, result
        return result.stdout

    assert b"PASS cow" in run_cow(), "COW self-test"
    for example in cow["examples"]:
        stem = example["path"][:-len(".cow")]
        options = ["--input", example["input"]] if example["input"] else []
        output = run_cow("--trace", "cow.trace", "--limit", "500000", *options, example["path"])
        expected = (root / (stem + ".expected")).read_bytes()
        assert output.rstrip(b"\n") == expected.rstrip(b"\n"), (example, output)
        end = (root / "cow.trace").read_text().splitlines()[-1].split(" ")
        assert end[0] == "end" and end[2] == "done", (example, end)
        print(example["path"], end[1], "COW steps")
