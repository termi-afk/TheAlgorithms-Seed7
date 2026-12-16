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
