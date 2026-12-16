// Adapted from Josef H.B. Schneider, J0s3f/aoc2026. See LICENSE-stepper.txt.
// Step-through debugger for the Seed7 solutions: runs the Seed7 interpreter (built to
// WebAssembly with the step tracer from ci/seed7-stepper) in a Web Worker and shows the
// recorded run: the current line, the call stack with the values of all parameters,
// local variables and results, and the full program output.
//
// The first run counts every step but stores only the first window. Seek
// requests replay with the same seed. Each window has its own call stack,
// source locations and variable changes, indexed by absolute step number.
"use strict";

window.Stepper = (() => {
  const WINDOW = 3000;
  const WINDOW_BEFORE = 750;
  const SHOWN_FRAMES = 24;     // the tracer keeps values for the innermost frames only (s7step.c)
  const TAG_STEP = 0, TAG_RET = 1, TAG_EXC = 2, TAG_CALL = 3, TAG_POP = 4;

  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  // ---------- assets (loaded once) ----------

  let assets = null;
  function loadAssets() {
    if (!assets) {
      const wasm = fetch("s7/s7step.wasm?v=2").then(res => {
        if (!res.ok) throw new Error("s7step.wasm: HTTP " + res.status);
        return WebAssembly.compileStreaming
          ? WebAssembly.compileStreaming(res).catch(() => fetch("s7/s7step.wasm?v=2")
            .then(r => r.arrayBuffer()).then(b => WebAssembly.compile(b)))
          : res.arrayBuffer().then(b => WebAssembly.compile(b));
      });
      const lib = fetch("s7/lib.json").then(res => {
        if (!res.ok) throw new Error("lib.json: HTTP " + res.status);
        return res.json();
      });
      assets = Promise.all([wasm, lib]).then(([module, libFiles]) => ({ module, libFiles }));
      assets.catch(() => { assets = null; });
    }
    return assets;
  }

  // Keep the UI responsive and long examples cancellable.
  function runInterpreter(job, handlers) {
    const worker = new Worker("stepper-worker.js?v=3");
    worker.onmessage = ({ data }) => handlers[data.type]?.(data);
    worker.onerror = e => handlers.fail({message: e.message || "Worker error"});
    worker.postMessage({ ...job, script: new URL("s7/s7step.js?v=2", location.href).href });
    return worker;
  }

  // ---------- the recorded run ----------

  function parseEvents(jsonl) {
    const events = [];
    for (const line of jsonl.split("\n")) {
      if (line) events.push(JSON.parse(line));
    }
    return events;
  }

  class Run {
    constructor(jsonl, bin) {
      this.files = new Map();     // id -> { path, name, lines }
      this.alias = new Map();     // id -> id of the first file with the same path
      this.funcs = [];            // id -> { name, f, l, vars }
      this.exceptions = new Map(); // step -> name
      this.end = null;
      for (const e of parseEvents(jsonl)) this.addMeta(e);
      this.buildSkeleton(new Uint32Array(bin));
      this.window = null;
      this.addWindow(jsonl);
    }

    addMeta(e) {
      if (e.t === "file") {
        // A program that parses and runs another program (parseStri) can
        // include the same file twice, once per program, under two ids.
        const first = [...this.files].find(([, f]) => f.path === e.path);
        if (first) {
          this.alias.set(e.id, first[0]);
          return;
        }
        const name = e.path.replace(/^\/work\//, "");
        this.files.set(e.id, { path: e.path, name, lines: e.src.replace(/\n$/, "").split("\n") });
      } else if (e.t === "fn") {
        this.funcs[e.id] = e;
      } else if (e.t === "x") {
        this.exceptions.set(e.n, e.x);
      } else if (e.t === "end") {
        this.end = e;
      }
    }

    buildSkeleton(words) {
      let numSteps = 0, numCalls = 0;
      for (let i = 0; i < words.length; i++) {
        const tag = words[i] >>> 29;
        if (tag <= TAG_EXC) numSteps++;
        else if (tag === TAG_CALL) numCalls++;
      }
      this.base = this.end.from;
      this.numSteps = this.end.steps;
      if (numSteps !== Math.min(this.numSteps, this.end.to) - this.base) {
        throw new Error("Missing step records. Refresh the page to reload the interpreter.");
      }
      this.stepWord = new Uint32Array(numSteps);   // file << 20 | line, tag in the top bits
      this.stepFrame = new Int32Array(numSteps);   // innermost frame at that step
      this.frameFunc = new Int32Array(numCalls);
      this.frameParent = new Int32Array(numCalls);
      this.frameDepth = new Int32Array(numCalls);
      let step = 0, frames = 0, cur = -1;
      for (let i = 0; i < words.length; i++) {
        const w = words[i], tag = w >>> 29;
        if (tag <= TAG_EXC) {
          this.stepWord[step] = w;
          this.stepFrame[step++] = cur;
        } else if (tag === TAG_CALL) {
          this.frameFunc[frames] = w & 0x1FFFFFFF;
          this.frameParent[frames] = cur;
          this.frameDepth[frames] = cur < 0 ? 0 : this.frameDepth[cur] + 1;
          cur = frames++;
        } else if (tag === TAG_POP) {
          cur = cur < 0 ? -1 : this.frameParent[cur];
        }
      }
    }

    tag(k) { return this.stepWord[k - this.base] >>> 29; }
    fileId(id) { return this.alias.get(id) ?? id; }
    file(k) { return this.fileId((this.stepWord[k - this.base] >>> 20) & 0x1FF); }
    line(k) { return this.stepWord[k - this.base] & 0xFFFFF; }
    depth(k) { const f = this.stepFrame[k - this.base]; return f < 0 ? -1 : this.frameDepth[f]; }

    // frames from outermost (index 0) to innermost
    stack(k) {
      const frames = [];
      for (let f = this.stepFrame[k - this.base]; f >= 0; f = this.frameParent[f]) frames.push(f);
      return frames.reverse();
    }

    // Variable values of one window of steps.
    addWindow(jsonl) {
      const events = parseEvents(jsonl);
      const end = events.find(e => e.t === "end");
      const win = {
        from: end ? end.from : 0,
        to: end ? Math.min(end.to, end.steps) : 0,
        values: new Map(),   // frame -> [var -> [[step, value], ...]]
        returns: new Map(),  // step -> value
      };
      for (const e of events) {
        if (e.t !== "s") continue;
        if (e.n >= this.numSteps) break;
        const stack = this.stack(e.n);
        for (const [depthIdx, varIdx, raw] of e.c) {
          const frame = stack[depthIdx];
          if (frame === undefined) continue;
          let vars = win.values.get(frame);
          if (!vars) win.values.set(frame, vars = []);
          const changes = vars[varIdx] || (vars[varIdx] = []);
          let value = raw;
          if (Array.isArray(raw) && raw[0] === "d") {
            value = applyDiff(changes.length ? changes[changes.length - 1][1] : null, raw);
          }
          changes.push([e.n, value]);
        }
        if ("rv" in e) win.returns.set(e.n, e.rv);
      }
      this.window = win;
    }

    hasValues(k) {
      return this.window && k >= this.window.from && k < this.window.to;
    }

    // value of variable varIdx of frame at step k (undefined: not recorded)
    value(frame, varIdx, k) {
      const changes = this.window.values.get(frame)?.[varIdx];
      if (!changes) return undefined;
      let lo = 0, hi = changes.length - 1, found = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (changes[mid][0] <= k) { found = mid; lo = mid + 1; } else hi = mid - 1;
      }
      return found < 0 ? undefined : changes[found][1];
    }
  }

  function applyDiff(old, [, length, changes]) {
    if (!Array.isArray(old) || (old[0] !== "a" && old[0] !== "h")) return ["?", "?"];
    const isArray = old[0] === "a";
    const elems = (isArray ? old[3] : old[2]).slice(0, length);
    for (const [pos, v] of changes) elems[pos] = v;
    return isArray ? ["a", old[1], length, elems] : ["h", length, elems];
  }

  // ---------- rendering values ----------

  const isScalar = v => v === null || typeof v === "number" ||
    (Array.isArray(v) && "IscefS?~".includes(v[0]) && v[0] !== "S");

  function scalarText(v) {
    if (v === null || v === undefined) return '<span class="opacity-50">—</span>';
    if (typeof v === "number") return `<span class="text-info">${v}</span>`;
    switch (v[0]) {
      case "I": return `<span class="text-info">${esc(v[1])}</span>`;
      case "f": return `<span class="text-info">${esc(v[1])}</span>`;
      case "s": return `<span class="text-success">"${esc(v[1])}${v.length > 2 ? `…</span><span class="opacity-50"> (${v[2]} chars)` : ""}"</span>`;
      case "c": return `<span class="text-success">'${esc(v[1])}'</span>`;
      case "e": return `<span class="text-secondary">${esc(v[1])}</span>`;
      case "~": return '<span class="opacity-50">…</span>';
      default: return `<span class="opacity-50">${esc(v[1] ?? "?")}</span>`;
    }
  }

  function renderValue(v, depth = 0) {
    if (isScalar(v)) return scalarText(v);
    switch (v[0]) {
      case "a": return renderArray(v, depth);
      case "h": return renderHash(v, depth);
      case "r": return renderStruct(v, depth);
      case "S": {
        const more = v[2] > v[1].length ? ` <span class="opacity-50">… ${v[2] - v[1].length} more</span>` : "";
        return `{${v[1].map(e => scalarText(e)).join(", ")}${more}}`;
      }
      case "p": return `<span class="opacity-50">→</span> ${renderValue(v[2], depth + 1)}`;
      default: return scalarText(v);
    }
  }

  const more = (shown, total) => total > shown
    ? `<div class="opacity-50">… ${total - shown} more (only the first ${shown} are recorded)</div>` : "";

  function renderArray([, min, len, elems], depth) {
    if (len === 0) return '<span class="opacity-50">empty array</span>';
    const strings = elems.every(e => Array.isArray(e) && e[0] === "s");
    if (strings && elems.length > 1) {
      // array of strings (puzzle input lines, grids): one row each, no quotes
      const rows = elems.map((e, i) =>
        `<tr><td class="pr-2 text-right opacity-50">${min + i}</td><td class="whitespace-pre">${esc(e[1])}${e.length > 2 ? "…" : ""}</td></tr>`);
      return `<div class="max-h-64 overflow-auto"><table class="font-mono">${rows.join("")}</table>${more(elems.length, len)}</div>`;
    }
    if (elems.every(isScalar)) {
      const cells = elems.map((e, i) =>
        `<span class="inline-flex flex-col items-center rounded border border-base-300 px-1">` +
        `<span class="text-[0.6rem] opacity-50">${min + i}</span><span>${scalarText(e)}</span></span>`);
      return `<div class="flex max-h-48 flex-wrap gap-0.5 overflow-auto">${cells.join("")}</div>${more(elems.length, len)}`;
    }
    const rows = elems.map((e, i) =>
      `<tr><td class="pr-2 align-top text-right opacity-50">${min + i}</td><td>${renderValue(e, depth + 1)}</td></tr>`);
    return `<div class="max-h-80 overflow-auto"><table>${rows.join("")}</table>${more(elems.length, len)}</div>`;
  }

  function renderHash([, size, entries], depth) {
    if (size === 0) return '<span class="opacity-50">empty hash</span>';
    const rows = entries.map(([k, d]) =>
      `<tr><td class="pr-2 align-top">${renderValue(k, depth + 1)}</td><td class="pr-1 align-top opacity-50">↦</td><td>${renderValue(d, depth + 1)}</td></tr>`);
    return `<div class="max-h-80 overflow-auto"><table>${rows.join("")}</table>${more(entries.length, size)}</div>`;
  }

  function renderStruct([, type, fields], depth) {
    const rows = fields.map(([name, value]) =>
      `<tr><td class="pr-2 align-top opacity-70">${esc(name)}</td><td>${renderValue(value, depth + 1)}</td></tr>`);
    const caption = type && !/^TEST_\d+$/.test(type) ? `<div class="text-[0.65rem] opacity-50">${esc(type)}</div>` : "";
    return `<div class="inline-block rounded border border-base-300 px-1">${caption}<table>${rows.join("")}</table></div>`;
  }

  // ---------- Seed7 syntax highlighting ----------

  const KEYWORDS = new Set(("const var func proc result local begin end if then elsif else while do for " +
    "range to downto repeat until case when otherwise return in inout ref is include array hash set of " +
    "struct new times key exception catch raise and or not div rem mod mdiv step noop sub interface " +
    "enum type value syntax system forward attr").split(" "));
  const TYPES = new Set(("integer string char boolean float bigInteger bitset void file text " +
    "TRUE FALSE").split(" "));

  function highlight(lines) {
    let inComment = false;
    return lines.map(line => {
      let out = "", i = 0;
      while (i < line.length) {
        if (inComment) {
          const endPos = line.indexOf("*)", i);
          const stop = endPos < 0 ? line.length : endPos + 2;
          out += `<span class="opacity-50 italic">${esc(line.slice(i, stop))}</span>`;
          i = stop;
          if (endPos >= 0) inComment = false;
          continue;
        }
        const rest = line.slice(i);
        let m;
        if (rest.startsWith("(*")) { inComment = true; continue; }
        if (rest[0] === "#") { out += `<span class="opacity-50 italic">${esc(rest)}</span>`; break; }
        if ((m = /^"(?:[^"\\]|\\.)*"?/.exec(rest)) || (m = /^'(?:[^'\\]|\\.)'/.exec(rest))) {
          out += `<span class="text-success">${esc(m[0])}</span>`;
        } else if ((m = /^\d+(?:\.\d+)?(?:_)?/.exec(rest))) {
          out += `<span class="text-info">${esc(m[0])}</span>`;
        } else if ((m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(rest))) {
          out += KEYWORDS.has(m[0]) ? `<span class="font-semibold text-primary">${m[0]}</span>`
            : TYPES.has(m[0]) ? `<span class="text-secondary">${m[0]}</span>` : m[0];
        } else {
          m = [rest[0]];
          out += esc(m[0]);
        }
        i += m[0].length;
      }
      return out;
    });
  }

  // ---------- the debugger view ----------

  let run = null;          // the recorded Run
  let k = 0;               // current step
  let shownFile = null;    // file id shown in the code view
  let codeLines = [];      // line elements of the shown file
  const breakpoints = new Set();   // "file:line"
  let windowWorker = null;
  let timer;
  let firstWindow, previousWindow;
  let total = 0;
  let job = null;
  let mainWorker = null;
  let generation = 0;
  let playTimer = null;
  const PLAY = "M6 4v16l13-8z", PAUSE = "M7 4v16M17 4v16";

  function showStatus(text) { $("dbgStatus").textContent = text; }

  function renderFileTabs() {
    const tabs = $("dbgFiles");
    tabs.innerHTML = "";
    if (run.files.size < 2) return;
    for (const [id, f] of run.files) {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "tab" + (id === shownFile ? " tab-active" : "");
      tab.textContent = f.name;
      tab.addEventListener("click", () => { showFile(id); markLines(); });
      tabs.append(tab);
    }
  }

  function showFile(id) {
    if (id === shownFile || !run.files.has(id)) return;
    shownFile = id;
    const file = run.files.get(id);
    const html = highlight(file.lines);
    const code = $("dbgCode");
    code.innerHTML = html.map((h, i) =>
      `<div class="dbg-line flex" data-line="${i + 1}">` +
      `<span class="dbg-gutter flex w-16 shrink-0 cursor-pointer select-none pr-2" title="Toggle breakpoint">` +
      `<span class="dbg-mark w-5 text-center"></span><span class="dbg-num flex-1 text-right opacity-50">${i + 1}</span></span>` +
      `<span class="whitespace-pre pr-4">${h || " "}</span></div>`).join("");
    codeLines = [...code.children];
    for (const bp of breakpoints) {
      const [f, l] = bp.split(":").map(Number);
      if (f === id) codeLines[l - 1]?.classList.add("dbg-bp");
    }
    renderFileTabs();
  }

  function markLines() {
    for (const el of $("dbgCode").querySelectorAll(".dbg-cur, .dbg-prev")) {
      el.classList.remove("dbg-cur", "dbg-prev", "bg-warning/30", "bg-error/30", "bg-base-300/60");
    }
    if (k > run.base && run.file(k - 1) === shownFile) {
      codeLines[run.line(k - 1) - 1]?.classList.add("dbg-prev", "bg-base-300/60");
    }
    if (run.file(k) === shownFile) {
      const el = codeLines[run.line(k) - 1];
      if (el) {
        el.classList.remove("dbg-prev", "bg-base-300/60");
        el.classList.add("dbg-cur", run.tag(k) === TAG_EXC ? "bg-error/30" : "bg-warning/30");
        const box = $("dbgCode");
        const top = el.offsetTop - box.offsetTop;
        if (top < box.scrollTop + 20 || top > box.scrollTop + box.clientHeight - 40) {
          box.scrollTop = top - box.clientHeight / 3;
        }
      }
    }
  }

  function renderFrames() {
    const stack = run.stack(k);
    const withValues = run.hasValues(k);
    const parts = [];
    const tag = run.tag(k);
    if (tag === TAG_EXC) {
      parts.push(`<div class="alert alert-error alert-soft py-2">Exception ${esc(run.exceptions.get(k) || "")} leaves this function</div>`);
    }
    for (let i = stack.length - 1; i >= 0; i--) {
      const frame = stack[i];
      const fn = run.funcs[run.frameFunc[frame]] || { name: "?", vars: [] };
      const inner = i === stack.length - 1;
      const fileName = run.files.get(run.fileId(fn.f))?.name || "";
      let body = "";
      if (stack.length - i > SHOWN_FRAMES) {
        if (i === stack.length - 1 - SHOWN_FRAMES) {
          parts.push(`<div class="text-sm opacity-60">… ${i + 1} more outer calls (values are recorded for the innermost ${SHOWN_FRAMES} only):
            ${stack.slice(0, i + 1).reverse().slice(0, 12).map(f => esc(run.funcs[run.frameFunc[f]]?.name || "?")).join(" ← ")}${i + 1 > 12 ? " ← …" : ""}</div>`);
        }
        continue;
      }
      if (!withValues) {
        body = `<div class="text-sm opacity-60">values not loaded</div>`;
      } else {
        const prevStack = k > run.window.from ? run.stack(k - 1) : [];
        const rows = fn.vars.map(([name, kind], v) => {
          const value = run.value(frame, v, k);
          const changed = prevStack.includes(frame) && value !== run.value(frame, v, k - 1);
          const kindLabel = kind === "local" ? "" : `<span class="badge badge-ghost badge-xs ml-1" title="${
            { in: "parameter", inout: "in out parameter: changes go to the caller's variable", result: "the function result" }[kind] || ""}">${
            kind === "inout" ? "in out" : kind === "in" ? "param" : kind}</span>`;
          return `<tr class="${changed ? "bg-warning/20" : ""}"><td class="w-1 whitespace-nowrap pr-3 align-top font-semibold">${esc(name)}${kindLabel}</td>` +
            `<td class="font-mono">${value === undefined ? '<span class="opacity-50">?</span>' : renderValue(value)}</td></tr>`;
        });
        body = rows.length ? `<table class="w-full text-xs">${rows.join("")}</table>`
          : `<div class="text-sm opacity-60">no parameters or local variables</div>`;
        if (inner && tag === TAG_RET) {
          const rv = run.window.returns.get(k);
          body += `<div class="mt-1 text-sm"><span class="badge badge-success badge-sm">returns</span> <span class="font-mono text-xs">${rv === null || rv === undefined ? "(nothing)" : renderValue(rv)}</span></div>`;
        }
      }
      parts.push(`<div class="rounded-box border ${inner ? "border-primary" : "border-base-300"} p-2">
        <div class="mb-1 flex items-baseline justify-between gap-2"><span class="font-mono font-bold">${esc(fn.name)}</span>
        <span class="text-xs opacity-50">${esc(fileName)}:${fn.l}</span></div>${body}</div>`);
    }
    if (!stack.length) parts.push(`<div class="text-sm opacity-60">not inside a function of the solution</div>`);
    $("dbgFrames").innerHTML = parts.join("");
  }

  function updateTotal(steps) {
    total = steps;
    $("dbgSlider").max = String(steps - 1);
    $("stepNumber").max = String(steps);
    updatePosition();
  }

  function updatePosition() {
    $("dbgSlider").value = String(k);
    let where = "";
    if (run.hasValues(k)) {
      const kind = run.tag(k) === TAG_RET ? " (return)" : run.tag(k) === TAG_EXC ? " (exception)" : "";
      where = `${kind} · line ${run.line(k)}`;
    }
    $("dbgStep").textContent = `Step ${(k + 1).toLocaleString()} of ${total.toLocaleString()}${where}`;
    const w = run.window;
    showStatus(w.from || w.to < total ?
      `Steps ${(w.from+1).toLocaleString()}–${w.to.toLocaleString()} loaded. Jumping farther replays the program to load that section.` : "");
  }

  function render() {
    updatePosition();
    if (run.file(k) !== shownFile) showFile(run.file(k));
    markLines();
    renderFrames();
  }

  function cancelReplay() {
    clearTimeout(timer);
    windowWorker?.terminate();
    windowWorker = null;
    $("dbgLoading").classList.add("hidden");
  }

  function replay(from, mode, label, done) {
    cancelReplay();
    $("dbgLoading").textContent = label;
    $("dbgLoading").classList.remove("hidden");
    const fail = ({ message }) => {
      if (worker !== windowWorker) return;
      cancelReplay();
      showStatus("Replay failed. " + message);
    };
    const worker = runInterpreter({ ...job, winFrom: from, winCount: WINDOW, mode }, {
      trace(data) {
        if (worker !== windowWorker) return;
        try {
          done(data);
        } catch (e) {
          fail(e);
        }
      },
      fail,
      exit() { fail({ message: "No trace returned." }); },
    });
    windowWorker = worker;
  }

  function goTo(step, debounce = false) {
    if (!run) return;
    cancelReplay();
    k = Math.max(0, Math.min(step, total - 1));
    const cached = [run, firstWindow, previousWindow].find(page => page?.hasValues(k));
    if (cached) {
      if (cached !== run) {
        previousWindow = run;
        run = cached;
      }
      render();
      return;
    }
    updatePosition();
    $("dbgFrames").textContent = "Replaying…";
    markLines();
    const load = () => {
      const from = Math.max(0, k - WINDOW_BEFORE);
      replay(from, "page", `Replaying to step ${(k+1).toLocaleString()}…`, ({ jsonl, bin }) => {
        const page = new Run(jsonl, bin);
        if (!page.hasValues(k)) throw new Error("The new run did not reach this step.");
        previousWindow = run;
        run = page;
        cancelReplay();
        render();
      });
    };
    if (debounce) timer = setTimeout(load, 150);
    else load();
  }

  // Search locally first. For a distant target the interpreter scans in
  // constant space, tracking either the first forward or last reverse match.
  function seek(direction, byLine, out = false) {
    if (!run.hasValues(k)) return;
    const edge = direction > 0 ? total - 1 : 0;
    if (byLine && !breakpoints.size) return goTo(edge);
    const depth = run.depth(k) - Number(out);
    for (let s = k + direction; run.hasValues(s); s += direction) {
      const hit = byLine ? run.tag(s) === TAG_STEP && breakpoints.has(run.file(s) + ":" + run.line(s))
                         : run.depth(s) <= depth;
      if (hit) return goTo(s);
    }
    if (run.hasValues(edge) || (!byLine && depth < 0)) return goTo(edge);
    const lines = [...breakpoints].map(bp => bp.split(":")[1]);
    const target = byLine ? "-1," + lines.join(",") : String(depth + 1);
    const mode = (direction > 0 ? "next:" : "prev:") + target;
    replay(direction > 0 ? run.window.to : run.window.from, mode, "Finding the next matching step…",
      ({ jsonl }) => {
        const end = parseEvents(jsonl).at(-1);
        goTo(end.match ?? edge);
      });
  }

  // ---------- automatic playback ----------

  function showPlayButton() {
    const playing = playTimer !== null;
    $("dbgPlay").innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${playing ? PAUSE : PLAY}"/></svg>` +
      (playing ? "Pause" : "Play");
    $("dbgPlay").setAttribute("aria-pressed", String(playing));
  }

  function pause() {
    clearInterval(playTimer);
    playTimer = null;
    showPlayButton();
  }

  // Advance at the chosen number of steps per second. Faster speeds move
  // several steps per tick. Playback waits while a replay loads distant
  // steps, and at the end while the program is still recording.
  function play() {
    if (playTimer) return pause();
    if (!run) return;
    if (k >= total - 1 && !mainWorker) goTo(0);
    const perSecond = Number($("dbgSpeed").value);
    const tick = Math.max(16, 1000 / perSecond);
    const stride = Math.max(1, Math.round(perSecond * tick / 1000));
    playTimer = setInterval(() => {
      if (!run || windowWorker) return;
      if (k >= total - 1) {
        if (!mainWorker) pause();
        return;
      }
      goTo(Math.min(total - 1, k + stride));
    }, tick);
    showPlayButton();
  }

  const nav = {
    first: () => goTo(0),
    last: () => goTo(total - 1),
    back: () => goTo(k - 1),
    next: () => goTo(k + 1),
    over: () => seek(1, false),
    backOver: () => seek(-1, false),
    out: () => seek(1, false, true),
    continue: () => seek(1, true),
    reverse: () => seek(-1, true),
  };

  function stop(keepTrace = false) {
    generation++;
    pause();
    cancelReplay();
    mainWorker?.terminate();
    mainWorker = null;
    if (!keepTrace || !run) {
      firstWindow = previousWindow = run = job = null;
      $("stepNumber").value = "";
      $("dbg").classList.add("hidden");
    }
  }

  // extra.files: more files for /work, by path; extra.args: program arguments.
  async function start(path, ui, extra = {}) {
    stop();
    const id = generation;
    breakpoints.clear();
    k = 0;
    shownFile = null;
    ui.onStatus("Loading the Seed7 interpreter…");
    try {
      const [{ module, libFiles }, source] = await Promise.all([
        loadAssets(), fetch("src/" + path).then(res => {
          if (!res.ok) throw new Error(path + ": HTTP " + res.status);
          return res.text();
        }),
      ]);
      if (id !== generation) return;
      const seed = crypto.getRandomValues(new Uint32Array(1))[0];
      job = { module, lib: libFiles, files: { ...extra.files, [path]: source }, main: path,
        args: extra.args || [], seed };
    } catch (e) {
      if (id === generation) ui.onDone("Could not load the interpreter or source. " + e.message, true);
      return;
    }
    ui.onStatus("Running the program and recording steps…");
    const started = performance.now();
    const receive = ({ jsonl, bin }, preview) => {
      try {
        const page = new Run(jsonl, bin);
        if (!page.numSteps) return;
        if (!run) {
          firstWindow = run = page;
          $("dbg").classList.remove("hidden");
          updateTotal(page.numSteps);
          render();
        } else {
          updateTotal(page.numSteps);
        }
        if (preview) ui.onStatus("You can start stepping while the program runs. The timeline will grow as it executes.");
      } catch (e) {
        worker.terminate();
        ui.onDone("Could not read the recorded steps. " + e.message, true);
      }
    };
    const worker = runInterpreter({ ...job, winFrom: 0, winCount: WINDOW, mode: "full" }, {
      out({ text }) { ui.onLog(text); },
      preview: data => receive(data, true),
      progress: ({ steps }) => { if (run) updateTotal(steps); },
      trace: data => receive(data, false),
      exit({ code }) {
        worker.terminate();
        mainWorker = null;
        const secs = ((performance.now() - started) / 1000).toFixed(2);
        if (code !== 0 || !run?.numSteps) {
          ui.onDone(`Program exited with code ${code}. See program output.`, true);
        } else {
          ui.onDone(`Completed in ${secs} s. All ${total.toLocaleString()} steps available.`);
        }
      },
      fail({ message }) {
        worker.terminate();
        mainWorker = null;
        ui.onLog(message);
        ui.onDone("The program failed: " + message, true);
      },
    });
    mainWorker = worker;
  }

  // ---------- wiring ----------

  function init() {
    const buttons = {
      dbgFirst: nav.first, dbgReverse: nav.reverse, dbgBackOver: nav.backOver, dbgBack: nav.back,
      dbgNext: nav.next, dbgOver: nav.over, dbgOut: nav.out, dbgContinue: nav.continue, dbgLast: nav.last,
    };
    for (const [id, fn] of Object.entries(buttons)) {
      $(id).addEventListener("click", () => {
        if (!run) return;
        pause();
        fn();
      });
    }
    $("dbgPlay").addEventListener("click", play);
    $("dbgSpeed").addEventListener("change", () => {
      if (playTimer) {
        pause();
        play();
      }
    });
    showPlayButton();
    $("dbgSlider").addEventListener("input", e => {
      pause();
      goTo(Number(e.target.value), true);
    });
    $("jump").addEventListener("submit", e => {
      e.preventDefault();
      pause();
      goTo($("stepNumber").valueAsNumber - 1);
    });
    $("dbgCode").addEventListener("click", e => {
      const gutter = e.target.closest(".dbg-gutter");
      if (!gutter || shownFile === null) return;
      const lineEl = gutter.parentElement;
      const key = shownFile + ":" + lineEl.dataset.line;
      if (breakpoints.has(key)) breakpoints.delete(key); else breakpoints.add(key);
      lineEl.classList.toggle("dbg-bp", breakpoints.has(key));
    });
    document.addEventListener("keydown", e => {
      if (!run || $("dbg").classList.contains("hidden")) return;
      if (e.target.closest("input, textarea, select") && e.target.type !== "range") return;
      if (e.key === " ") {
        if (e.target.closest("button, a")) return;
        e.preventDefault();
        play();
        return;
      }
      const keys = {
        ArrowRight: e.shiftKey ? nav.over : nav.next,
        ArrowLeft: e.shiftKey ? nav.backOver : nav.back,
        ArrowUp: nav.out,
        Home: nav.first, End: nav.last,
        F8: e.shiftKey ? nav.reverse : nav.continue,
      };
      const fn = keys[e.key];
      if (fn) { e.preventDefault(); pause(); fn(); }
    });
  }

  return { start, stop, init, loadAssets, runInterpreter };
})();
