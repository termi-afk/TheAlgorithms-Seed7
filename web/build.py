"""Build the Pages catalog from the repository's tracked Seed7 programs."""

import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
OUT = ROOT / "_site"


def program_title(path, source):
    header = re.search(r"^\(\*\s+(.+?)\s*\*\)$", source, re.M)
    title = header[1] if header else path.stem.replace("_", " ").capitalize()
    if path.parent.name == "project_euler":
        number = path.stem.removeprefix("problem_")
        return f"Problem {number}" + (f" · {title}" if header else "")
    return title


def browser_example(path, source):
    """Replace network endpoints with local fixtures, retaining the algorithm."""
    def edit(old, new):
        nonlocal source
        if source.count(old) != 1:
            raise ValueError(f"{path}: review browser fixture for {old!r}")
        source = source.replace(old, new)

    if path == "file_transfer/send_file.sd7":
        edit('  include "listener.s7i";', '')
        edit("    var listener: server is listener.value;", "")
        edit("    server := openInetListener(port);", '    inputFile := open(fileName, "w");')
        edit("    listen(server, 5);", '    write(inputFile, "a" mult 1100); close(inputFile);')
        edit("connection := accept(server);", 'connection := open("sent.txt", "w");')
        edit("greeting := gets(connection, 1024);", 'greeting := "Hello server!";')
        edit("    close(server);", '    writeln("Sent 1100 bytes to sent.txt");')
        edit("once is FALSE", "once is TRUE")
    elif path == "file_transfer/receive_file.sd7":
        edit('  include "socket.s7i";', '')
        edit("connection := openInetSocket(hostName, port);", 'connection := open("packet", "w");')
        edit('write(connection, "Hello server!");', 'write(connection, "b" mult 1100);')
        edit("flush(connection);", 'close(connection); connection := open("packet", "r");')
    elif path in ("web_programming/crawl_google_results.sd7", "web_programming/instagram_video.sd7"):
        edit('  include "gethttp.s7i";', '')
        edit('  include "gethttps.s7i";', '')
        fetch = source[source.index("    if startsWith(url"):source.index("  end func;")]
        if "instagram" in path:
            edit(fetch, '    if startsWith(url, DEFAULT_API_BASE) then\n'
                        '      body := "https://example.org/video";\n'
                        '    else\n      body := "sample video bytes";\n    end if;\n')
            edit('arguments := argv(PROGRAM);', 'arguments := [] ("demo", DEFAULT_API_BASE, "demo.mp4");')
        else:
            edit(fetch, r'    body := "<a class=\"eZt8xd\" href=\"/seed7\">Seed7</a>";' + '\n')
    return source


# Programs with their own page in the explorer. They ship the other tracked
# files of their directory (local libraries, examples) except sources, notes
# and tools.
VIEWS = {"interpreters/cow/cow.sd7": "cow"}
SKIPPED_SUFFIXES = {".sd7", ".md", ".py"}


def support_files(name, tracked):
    folder = name.rsplit("/", 1)[0] + "/"
    return sorted(path for path in tracked
                  if path.startswith(folder) and Path(path).suffix not in SKIPPED_SUFFIXES)


def cow_examples(files):
    """List the example programs by size, titled by their first comment line."""
    examples = []
    for path in files:
        if not path.endswith(".cow"):
            continue
        source = (ROOT / path).read_text(encoding="utf-8")
        title = re.match(r"#\s*(.+)", source)
        stem = path[:-len(".cow")]
        examples.append(dict(
            path=path,
            title=title[1].rstrip(".") if title else Path(path).stem,
            instructions=len(re.findall(r"\b(?:moo|mOo|moO|mOO|Moo|MOo|MoO|MOO|OOO|MMM|OOM|oom)\b",
                                        re.sub(r"#[^\n]*|\(\*.*?\*\)", " ", source, flags=re.S))),
            input=stem + ".input" if stem + ".input" in files else None))
    first = [e for e in examples if e["path"].endswith("/hello.cow")]
    return first + sorted((e for e in examples if e not in first), key=lambda e: e["instructions"])


def bundle_library(directory, sources, local=()):
    """Collect the transitive standard library includes for the virtual filesystem."""
    libs = {"test.s7i": (ROOT / "lib/test.s7i").read_text(encoding="utf-8")}
    pending = [*sources, *libs.values()]
    while pending:
        for name in re.findall(r'\binclude\s+"([\w.-]+\.s7i)"', pending.pop()):
            if name not in libs and name not in local:
                libs[name] = (directory / name).read_text(encoding="utf-8")
                pending.append(libs[name])
    (OUT / "s7").mkdir(exist_ok=True)
    (OUT / "s7/lib.json").write_text(json.dumps(libs), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--engine", type=Path, required=True, help="output of ci/build-seed7.sh")
    args = parser.parse_args()
    tracked = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT).decode().split("\0")
    paths = [name for name in tracked if name.endswith(".sd7")]
    catalog, sources, local = [], [], set()
    OUT.mkdir(exist_ok=True)

    def publish(name, text):
        target = OUT / "src" / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding="utf-8", newline="\n")

    for name in paths:
        path = ROOT / name
        original = path.read_text(encoding="utf-8")
        source = browser_example(name, original)
        sources.append(source)
        item = dict(path=name, title=program_title(path, original), fixture=source != original)
        if name in VIEWS:
            item.update(view=VIEWS[name], files=support_files(name, tracked))
            for extra in item["files"]:
                text = (ROOT / extra).read_text(encoding="utf-8")
                publish(extra, text)
                if extra.endswith(".s7i"):
                    sources.append(text)
                    local.add(Path(extra).name)
            if VIEWS[name] == "cow":
                item["examples"] = cow_examples(item["files"])
        catalog.append(item)
        publish(name, source)
    bundle_library(args.engine / "lib", sources, local)
    for name in ("s7step.js", "s7step.wasm", "GPL.txt", "LGPL.txt", "seed7-source.tar.gz"):
        shutil.copyfile(args.engine / name, OUT / "s7" / name)
    shutil.copyfile(WEB / "LICENSE-stepper.txt", OUT / "LICENSE-stepper.txt")
    for path in WEB.glob("*"):
        if path.name == "app.js":
            script = path.read_text(encoding="utf-8")
            revision = os.environ.get("GITHUB_SHA", "HEAD")
            (OUT / path.name).write_text(script.replace("/blob/HEAD/", f"/blob/{revision}/"), encoding="utf-8")
        elif path.suffix in {".js", ".css", ".html", ".svg"}:
            shutil.copyfile(path, OUT / path.name)
    shutil.copyfile(ROOT / "LICENSE.md", OUT / "LICENSE.md")
    (OUT / "catalog.json").write_text(json.dumps(catalog), encoding="utf-8")
    print(f"Built {len(catalog)} programs in {OUT}")


if __name__ == "__main__":
    main()
