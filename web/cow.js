// COW programs in the explorer: run a COW program with the Seed7 COW
// interpreter (interpreters/cow) and step through the instructions it ran.
//
// The interpreter writes one trace line per executed instruction:
//   <instruction index> <pointer> <current cell> <register or ->
// with the state after that instruction, and a final line
//   end <steps> <done|limit|error> <message>
// Every COW instruction changes at most the current cell, so these lines
// are enough to rebuild the memory and the output at any step.
"use strict";

window.CowView = (() => {
  const LIMIT = 500000;
  const CHECKPOINT = 1024;     // memory snapshots, for fast jumps
  const CONTEXT = 14;          // source lines around the current one
  const SMALL = 300;           // sources up to this many lines are shown whole
  const WORDS = ["moo", "mOo", "moO", "mOO", "Moo", "MOo", "MoO", "MOO", "OOO", "MMM", "OOM", "oom"];
  const GROUP = ["loop", "move", "move", "meta", "io", "math", "math", "loop", "math", "meta", "io", "io"];
  const TRACE = "cow-trace.txt", PROGRAM = "program.cow", INPUT = "input.txt";
  const PLAY = "M6 4v16l13-8z", PAUSE = "M7 4v16M17 4v16";

  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const svg = d => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
  const fmt = n => n.toLocaleString("en-US");

  let entry = null;            // catalog entry of the interpreter
  let support = null;          // its files for /work, by path
  let runDebugger = () => {};
  let worker = null;
  let generation = 0;
  let rec = null;              // the recorded run
  let k = 0;                   // position: steps executed so far
  let timer = null;
  let shown = [0, -1];         // source lines in the code view

  // ---------- the program text ----------

  // Same rules as cowTokens in cow.s7i: Seed7 comments are skipped and a
  // word is a run of letters, digits and underscores.
  function tokenize(src) {
    const words = [], comments = [];
    let i = 0, line = 1;
    const isWord = c => /[A-Za-z0-9_]/.test(c);
    while (i < src.length) {
      const c = src[i];
      if (c === "\n") {
        line++;
        i++;
      } else if (c === "#") {
        const start = i;
        while (i < src.length && src[i] !== "\n") i++;
        comments.push([start, i]);
      } else if (src.startsWith("(*", i)) {
        const start = i;
        let depth = 0;
        do {
          if (src.startsWith("(*", i)) { depth++; i += 2; }
          else if (src.startsWith("*)", i)) { depth--; i += 2; }
          else { if (src[i] === "\n") line++; i++; }
        } while (depth > 0 && i < src.length);
        comments.push([start, i]);
      } else if (isWord(c)) {
        const start = i;
        while (i < src.length && isWord(src[i])) i++;
        words.push({ start, stop: i, line, op: WORDS.indexOf(src.slice(start, i)) });
      } else {
        i++;
      }
    }
    return { words, comments };
  }

  // HTML for every source line; instructions carry their index.
  function renderLines(src) {
    const { words, comments } = tokenize(src);
    const instr = [];
    const marks = [];
    for (const w of words) {
      if (w.op >= 0) {
        instr.push(w);
        marks.push([w.start, w.stop, `<span class="cw ${GROUP[w.op]}" data-i="${instr.length}">`]);
      } else {
        marks.push([w.start, w.stop, '<span class="cw bad">']);
      }
    }
    for (const [a, b] of comments) marks.push([a, b, '<span class="cc">']);
    marks.sort((x, y) => x[0] - y[0]);
    let html = "", pos = 0;
    for (const [a, b, open] of marks) {
      html += esc(src.slice(pos, a));
      // a span may not cross a line break
      html += src.slice(a, b).split("\n").map(part => open + esc(part) + "</span>").join("\n");
      pos = b;
    }
    html += esc(src.slice(pos));
    return { lines: html.split("\n"), instr };
  }

  // ---------- the recorded run ----------

  function parseTrace(text, program) {
    const lines = text.split("\n");
    if (lines.at(-1) === "") lines.pop();
    const last = lines.pop() || "";
    const endMatch = /^end (\d+) (\w+) ?(.*)$/.exec(last);
    if (!endMatch) throw new Error("The trace has no end line.");
    const n = lines.length;
    const r = {
      n, status: endMatch[2], message: endMatch[3],
      pc: new Int32Array(n + 1), ptr: new Int32Array(n + 1),
      val: new Float64Array(n + 1), reg: new Float64Array(n + 1),
      before: new Float64Array(n + 1), op: new Int8Array(n + 1),
      outEnd: new Int32Array(n + 1), checkpoints: [], output: "",
      program,
    };
    r.ptr[0] = 1;
    r.reg[0] = NaN;
    let mem = [0];
    const out = [];
    let outLength = 0;
    r.checkpoints.push([0]);
    for (let i = 1; i <= n; i++) {
      const [pc, ptr, val, reg] = lines[i - 1].split(" ");
      r.pc[i] = Number(pc);
      r.ptr[i] = Number(ptr);
      r.val[i] = Number(val);
      r.reg[i] = reg === "-" ? NaN : Number(reg);
      const before = mem[r.ptr[i - 1] - 1] ?? 0;
      const word = program.instr[r.pc[i] - 1];
      const op = word ? (word.op === 3 ? before : word.op) : -1;
      r.before[i] = before;
      r.op[i] = op >= 0 && op <= 11 ? op : -1;
      if (op === 4 && before !== 0) {
        out.push(String.fromCharCode(((before % 256) + 256) % 256));
        outLength++;
      } else if (op === 10) {
        const s = r.val[i] + "\n";
        out.push(s);
        outLength += s.length;
      }
      r.outEnd[i] = outLength;
      while (mem.length < r.ptr[i]) mem.push(0);
      mem[r.ptr[i] - 1] = r.val[i];
      if (i % CHECKPOINT === 0) r.checkpoints.push(mem.slice());
    }
    r.output = out.join("");
    return r;
  }

  function memoryAt(step) {
    const c = Math.floor(step / CHECKPOINT);
    const mem = rec.checkpoints[c].slice();
    for (let i = c * CHECKPOINT + 1; i <= step; i++) {
      while (mem.length < rec.ptr[i]) mem.push(0);
      mem[rec.ptr[i] - 1] = rec.val[i];
    }
    return mem;
  }

  function explain(i) {
    if (i === 0) return "Before the first instruction. All memory blocks are 0 and the register is empty.";
    const word = rec.program.instr[rec.pc[i] - 1];
    const op = rec.op[i], before = rec.before[i], after = rec.val[i];
    const cell = `block ${rec.ptr[i] - 1}`;
    let text = "";
    switch (op) {
      case 0: text = "jumps back to its MOO, which checks the block again"; break;
      case 1: case 2: text = `moves to ${cell}`; break;
      case 4: text = before === 0
        ? `reads a character into ${cell}: ${after < 0 ? "end of input (-1)" : `'${esc(String.fromCharCode(after))}' (${after})`}`
        : `prints '${esc(String.fromCharCode(((before % 256) + 256) % 256))}' (${before})`; break;
      case 5: text = `decrements ${cell} to ${after}`; break;
      case 6: text = `increments ${cell} to ${after}`; break;
      case 7: text = before === 0
        ? "finds 0 and jumps past its matching moo"
        : `finds ${before}, so the loop body runs`; break;
      case 8: text = `sets ${cell} to 0`; break;
      case 9: text = Number.isNaN(rec.reg[i])
        ? `pastes the register into ${cell} and empties it`
        : `copies ${after} into the register`; break;
      case 10: text = `prints the number ${after}`; break;
      case 11: text = `reads the number ${after}`; break;
      default: text = "stops the program";
    }
    if (i === rec.n && rec.status === "error") text = "cannot run";
    else if (word?.op === 3) {
      text = `runs the instruction in memory, ${before} = ${WORDS[before] ?? "invalid"}, which ${text}`;
    }
    const halted = i === rec.n && rec.status !== "done" ? ` <b class="error">${esc(rec.message)}</b>` : "";
    return `<span class="cw ${GROUP[word?.op] || ""}">${word ? WORDS[word.op] : "?"}</span> ${text}.${halted}`;
  }

  // ---------- the view ----------

  function showCode() {
    const lines = rec.program.lines;
    const cur = k > 0 ? rec.program.instr[rec.pc[k] - 1] : null;
    const next = k < rec.n ? rec.program.instr[rec.pc[k + 1] - 1] : null;
    const focus = (cur || next || { line: 1 }).line;
    const code = $("cowCode");
    if (focus < shown[0] + 3 || focus > shown[1] - 3 || shown[1] < 0) {
      const from = lines.length <= SMALL ? 1 : Math.max(1, focus - CONTEXT);
      const to = lines.length <= SMALL ? lines.length : Math.min(lines.length, focus + CONTEXT);
      if (from !== shown[0] || to !== shown[1]) {
        let html = from > 1 ? `<div class="cowMore">… ${fmt(from - 1)} lines above</div>` : "";
        for (let l = from; l <= to; l++) {
          html += `<div class="cowLine"><span class="cowNum">${l}</span><span class="cowText">${lines[l - 1] || " "}</span></div>`;
        }
        if (to < lines.length) html += `<div class="cowMore">… ${fmt(lines.length - to)} lines below</div>`;
        code.innerHTML = html;
        shown = [from, to];
      }
    }
    for (const el of code.querySelectorAll(".cur, .next")) el.classList.remove("cur", "next");
    const curEl = k > 0 ? code.querySelector(`[data-i="${rec.pc[k]}"]`) : null;
    const nextEl = k < rec.n ? code.querySelector(`[data-i="${rec.pc[k + 1]}"]`) : null;
    nextEl?.classList.add("next");
    curEl?.classList.add("cur");
    const el = curEl || nextEl;
    if (el) {
      const top = el.offsetTop - code.offsetTop;
      if (top < code.scrollTop + 20 || top > code.scrollTop + code.clientHeight - 40) {
        code.scrollTop = top - code.clientHeight / 3;
      }
    }
  }

  function showMemory() {
    const mem = memoryAt(k);
    const p = rec.ptr[k] - 1;
    const changed = k > 0 && rec.ptr[k] === rec.ptr[k - 1] && rec.val[k] !== rec.before[k] ? p : -1;
    const from = Math.max(0, Math.min(p - 6, mem.length - 14));
    const to = Math.min(mem.length - 1, from + 13);
    let cells = from > 0 ? `<span class="cowGap">… ${fmt(from)}</span>` : "";
    for (let i = from; i <= to; i++) {
      cells += `<span class="cowCell${i === p ? " ptr" : ""}${i === changed ? " changed" : ""}">` +
        `<span class="cowIdx">${i}</span><span class="cowVal">${mem[i]}</span></span>`;
    }
    if (to < mem.length - 1) cells += `<span class="cowGap">${fmt(mem.length - 1 - to)} more …</span>`;
    const reg = Number.isNaN(rec.reg[k]) ? '<span class="opacity-50">empty</span>' : `<b>${rec.reg[k]}</b>`;
    $("cowMemory").innerHTML = `<div class="cowTape">${cells}</div>
      <div class="cowFacts"><span>Pointer <b>block ${p}</b></span><span>Register ${reg}</span>
      <span>Blocks used <b>${fmt(mem.length)}</b></span></div>`;
    $("cowOut").textContent = rec.output.slice(0, rec.outEnd[k]);
    $("cowOut").scrollTop = $("cowOut").scrollHeight;
  }

  function render() {
    $("cowSlider").max = String(rec.n);
    $("cowSlider").value = String(k);
    $("cowStepNumber").max = String(rec.n);
    $("cowStep").textContent = `Step ${fmt(k)} of ${fmt(rec.n)}`;
    $("cowExplain").innerHTML = explain(k);
    showCode();
    showMemory();
  }

  function goTo(step) {
    if (!rec) return;
    k = Math.max(0, Math.min(rec.n, step));
    render();
    if (k === rec.n) pause();
  }

  function pause() {
    clearInterval(timer);
    timer = null;
    $("cowPlay").innerHTML = svg(PLAY) + "Play";
  }

  function play() {
    if (timer) return pause();
    if (!rec) return;
    if (k === rec.n) k = 0;
    const perSecond = Number($("cowSpeed").value);
    const tick = Math.max(16, 1000 / perSecond);
    const stride = Math.max(1, Math.round(perSecond * tick / 1000));
    $("cowPlay").innerHTML = svg(PAUSE) + "Pause";
    timer = setInterval(() => goTo(k + stride), tick);
  }

  function status(text, error = false) {
    $("cowStatus").textContent = text;
    $("cowStatus").classList.toggle("error", error);
  }

  // ---------- running ----------

  // The interpreter, its library and examples, the program and its input.
  function files() {
    return { ...support, [PROGRAM]: $("cowSource").value, [INPUT]: $("cowInput").value };
  }

  // Arguments for the Seed7 debugger run of the same program.
  function debuggerExtra() {
    return {
      files: files(),
      args: ["--lib", "/seed7/lib", "--limit", String(LIMIT), "--input", INPUT, PROGRAM],
    };
  }

  function stop() {
    generation++;
    pause();
    worker?.terminate();
    worker = null;
  }

  async function run() {
    stop();
    const id = generation;
    const source = $("cowSource").value;
    status("Running the COW program in the Seed7 interpreter…");
    let assets;
    try {
      assets = await Stepper.loadAssets();
    } catch (e) {
      if (id === generation) status("Could not load the interpreter. " + e.message, true);
      return;
    }
    if (id !== generation) return;
    runDebugger();
    const errors = [], printed = [];
    let traced = null;
    const started = performance.now();
    worker = Stepper.runInterpreter({
      module: assets.module, lib: assets.libFiles, files: files(), main: entry.path,
      args: ["--lib", "/seed7/lib", "--trace", TRACE, "--limit", String(LIMIT), "--input", INPUT, PROGRAM],
      seed: 1, plain: true, collect: [TRACE],
    }, {
      out({ text, err }) { (err ? errors : printed).push(text); },
      files({ files: collected }) { traced = collected[TRACE]; },
      exit({ code }) {
        if (id !== generation) return;
        worker.terminate();
        worker = null;
        if (code !== 0 || traced === null) {
          $("cowView").classList.add("hidden");
          const shown = errors.length ? errors : printed.slice(-8);
          status(shown.join("\n") || `The interpreter exited with code ${code}.`, true);
          return;
        }
        try {
          rec = parseTrace(traced, renderLines(source));
        } catch (e) {
          status("Could not read the trace. " + e.message, true);
          return;
        }
        const secs = ((performance.now() - started) / 1000).toFixed(2);
        const steps = `${fmt(rec.n)} instructions (${secs} s)`;
        status({
          done: `The program ended after ${steps}.${rec.message ? " " + rec.message : ""}`,
          limit: `Stopped at the limit of ${steps}. The program may never end.`,
          error: `The program failed after ${steps}: ${rec.message}`,
        }[rec.status] ?? rec.message, rec.status !== "done");
        shown = [0, -1];
        $("cowView").classList.remove("hidden");
        goTo(0);
      },
      fail({ message }) {
        if (id !== generation) return;
        worker?.terminate();
        worker = null;
        status("The interpreter failed: " + message, true);
      },
    });
  }

  function choose(index) {
    const ex = entry.examples[index];
    $("cowSource").value = support[ex.path];
    $("cowInput").value = ex.input ? support[ex.input] : "";
    $("cowSize").textContent = `${fmt(ex.instructions)} instructions`;
  }

  async function open(item, debuggerRun) {
    stop();
    entry = item;
    runDebugger = debuggerRun;
    rec = null;
    $("cow").hidden = false;
    $("cowView").classList.add("hidden");
    const id = generation;
    status("Loading the examples…");
    try {
      const paths = [item.path, ...item.files];
      const texts = await Promise.all(paths.map(path => fetch("src/" + path).then(res => {
        if (!res.ok) throw new Error(path + ": HTTP " + res.status);
        return res.text();
      })));
      if (id !== generation) return;
      support = Object.fromEntries(paths.map((path, i) => [path, texts[i]]));
    } catch (e) {
      if (id === generation) status("Could not load the examples. " + e.message, true);
      return;
    }
    $("cowExample").replaceChildren(...item.examples.map((ex, i) =>
      new Option(`${ex.title} (${fmt(ex.instructions)} instructions)`, i)));
    $("cowExample").value = "0";
    choose(0);
    run();
  }

  function close() {
    stop();
    entry = null;
    rec = null;
    $("cow").hidden = true;
  }

  function init() {
    $("cowRun").addEventListener("click", run);
    $("cowExample").addEventListener("change", e => { choose(Number(e.target.value)); run(); });
    $("cowSource").addEventListener("input", () => {
      $("cowSize").textContent = `${fmt(tokenize($("cowSource").value).words.filter(w => w.op >= 0).length)} instructions · edited`;
    });
    for (const id of ["cowSource", "cowInput"]) {
      $(id).addEventListener("keydown", e => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); }
      });
    }
    const nav = {
      cowFirst: () => goTo(0), cowBack: () => goTo(k - 1), cowNext: () => goTo(k + 1),
      cowLast: () => goTo(rec.n), cowPlay: play,
    };
    for (const [id, fn] of Object.entries(nav)) $(id).addEventListener("click", () => rec && fn());
    $("cowSlider").addEventListener("input", e => { pause(); goTo(Number(e.target.value)); });
    $("cowSpeed").addEventListener("change", () => { if (timer) { pause(); play(); } });
    $("cowJump").addEventListener("submit", e => {
      e.preventDefault();
      pause();
      const step = $("cowStepNumber").valueAsNumber;
      if (Number.isFinite(step)) goTo(step);
    });
    $("cowView").addEventListener("keydown", e => {
      if (!rec || e.target.closest("input:not([type=range]), select")) return;
      if (e.key === " " && e.target.closest("button")) return;
      const keys = {
        ArrowRight: () => goTo(k + 1), ArrowLeft: () => goTo(k - 1),
        Home: () => goTo(0), End: () => goTo(rec.n), " ": play,
      };
      const fn = keys[e.key];
      if (fn) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key !== " ") pause();
        fn();
      }
    });
    $("cowPlay").innerHTML = svg(PLAY) + "Play";
  }

  return { init, open, close, run, stop, debuggerExtra, tokenize, parseTrace, renderLines };
})();
