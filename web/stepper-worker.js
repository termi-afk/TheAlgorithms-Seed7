// Adapted from Josef H.B. Schneider, J0s3f/aoc2026. See LICENSE-stepper.txt.
// A single use worker mounts the standard library and program in memory.
"use strict";

function s7stepStart(job, send) {
  const trace = "/trace.jsonl";
  const settings = {
    arguments: [
      "-q", "-l", "/seed7/lib",
      "-y", `${job.maxSteps}:${trace}`, "-Y", "/work/",
      "-W", `${job.winFrom}:${job.winCount}${job.stopAfterWindow ? ":stop" : ""}`,
      job.main,
    ],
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
    s7stepDone() {
      let jsonl = "", bin = new ArrayBuffer(0);
      try {
        jsonl = FS.readFile(trace, { encoding: "utf8" });
        bin = FS.readFile(trace + ".bin").slice().buffer;
      } catch (e) {
        send({ type: "fail", message: "no trace was written: " + e });
        return;
      }
      send({ type: "trace", jsonl, bin }, [bin]);
    },
    onExit: code => send({ type: "exit", code }),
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
