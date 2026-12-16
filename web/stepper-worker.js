// Adapted from Josef H.B. Schneider, J0s3f/aoc2026. See LICENSE-stepper.txt.
// A single use worker mounts the standard library and program in memory.
"use strict";

function s7stepStart(job, send) {
  const trace = "/trace.jsonl";
  function readTrace(type, steps) {
    try {
      let jsonl = FS.readFile(trace, { encoding: "utf8" });
      if (type === "preview") {
        jsonl += JSON.stringify({ t: "end", steps, from: 0, to: steps });
      }
      const bin = FS.readFile(trace + ".bin").slice().buffer;
      send({ type, jsonl, bin }, [bin]);
    } catch (e) {
      send({ type: "fail", message: "Could not read the trace. " + e });
    }
  }
  // A plain job runs without the step tracer and returns the files
  // named in job.collect when the program exits.
  const tracing = job.plain ? [] : [
    "-y", trace, "-Y", "/work/",
    "-W", `${job.winFrom}:${job.winCount}:${job.mode}`,
  ];
  function collect() {
    const files = {};
    for (const path of job.collect || []) {
      try {
        files[path] = FS.readFile("/work/" + path, { encoding: "utf8" });
      } catch (e) {
        files[path] = null;
      }
    }
    return files;
  }
  const settings = {
    replaySeed: job.seed,
    arguments: ["-q", "-l", "/seed7/lib", ...tracing, job.main, ...(job.args || [])],
    print: text => send({ type: "out", text }),
    printErr: text => send({ type: "out", text, err: true }),
    instantiateWasm(imports, done) {
      WebAssembly.instantiate(job.module, imports).then(instance => done(instance),
        e => send({ type: "fail", message: "could not start the interpreter: " + e }));
      return {};
    },
    preRun: [() => {
      FS.mkdirTree("/seed7/lib");
      for (const [name, text] of Object.entries(job.lib)) FS.writeFile("/seed7/lib/" + name, text);
      for (const [path, text] of Object.entries(job.files)) {
        const dir = "/work/" + path.split("/").slice(0, -1).join("/");
        FS.mkdirTree(dir);
        FS.writeFile("/work/" + path, text);
      }
      FS.chdir("/work");
    }],
    s7stepProgress(steps) {
      if (steps === job.winCount) readTrace("preview", steps);
      else send({ type: "progress", steps });
    },
    s7stepDone() { readTrace("trace"); },
    onExit: code => {
      if (job.plain) send({ type: "files", files: collect() });
      send({ type: "exit", code });
    },
    onAbort: what => send({ type: "fail", message: "aborted: " + what }),
  };
  self.addEventListener("error", e => send({ type: "fail", message: String(e.message || e) }));
  self.addEventListener("unhandledrejection", e => send({ type: "fail", message: String(e.reason) }));

  self.Module = settings;
  importScripts(job.script);
  // Seed7 reads QUERY_STRING from the last script during startup.
  self.document = { getElementsByTagName: () => [{ src: job.script }] };
}

self.onmessage = ({ data: job }) =>
  s7stepStart(job, (msg, transfer) => self.postMessage(msg, transfer || []));
