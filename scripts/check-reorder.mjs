#!/usr/bin/env node
// The reorder gate: how many DOM moves a keyed reorder actually costs, in Chrome.
//
// Why this is not a jsdom test. jsdom's `insertBefore` is an array splice: it costs O(n) and
// reports nothing about the browser's own bookkeeping, so a patch loop that re-inserts an
// entire list looks like a constant-factor slowdown there and like a stutter in Chrome. The
// count of insertions is the same in both, which is why the *count* is the assertion and the
// wall-clock number is only printed.
//
// What this guard exists for. `patchChildren` used to place a reordered list with
//
//   ordered.forEach((node, index) => { if (childNodes[index] !== node) insertBefore(...) })
//
// which is subtly wrong: every insert shifts the child list, so the index the next iteration
// reads is stale, and the loop re-inserts the whole tail. Moving one row from the top to the
// bottom of a 1,000-row list issued 999 inserts. The order was always correct, so no test
// caught it; only a browser measured the cost.
//
// The fix is a longest-increasing-subsequence pass (`placeOrdered` in packages/core/src/
// render.ts): nodes whose current positions already ascend keep their relative order and are
// never touched, and the rest are inserted right to left. One move is one insert; a reversal
// is n - 1.
//
// Usage: node scripts/check-reorder.mjs      (part of `pnpm verify`)

import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(here, "..");
const CHROME =
  process.env.CHROME_PATH ??
  [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].find((candidate) => existsSync(candidate));

if (CHROME === undefined) {
  console.log("reorder: no Chrome found (set CHROME_PATH)");
  process.exit(1);
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

// 1. Bundle the renderer the way a host would consume it.
//
// The package ships its source (`exports` points at .ts), and the bench needs a real ES module
// a browser can import. Vite is already a dependency; a library build of one entry is 40ms.
const work = mkdtempSync(join(tmpdir(), "ui-kit-reorder-"));
const entry = join(work, "entry.ts");
const configPath = join(work, "vite.config.ts");
writeFileSync(entry, 'export { create, update } from ' + JSON.stringify(join(root, "packages/web/src/strict/render.ts")) + ";\n");
writeFileSync(
  configPath,
  [
    'import { defineConfig } from ' + JSON.stringify(join(root, "node_modules/vite-plus/dist/index.js")) + ";",
    "export default defineConfig({",
    "  root: " + JSON.stringify(work) + ",",
    "  logLevel: 'warn',",
    "  build: {",
    "    lib: { entry: " + JSON.stringify(entry) + ", formats: ['es'], fileName: 'render' },",
    "    outDir: " + JSON.stringify(join(work, "dist")) + ",",
    "    minify: false,",
    "    target: 'es2022',",
    "    emptyOutDir: true,",
    "  },",
    "});",
    "",
  ].join("\n"),
);

const build = spawnSync(join(root, "node_modules/.bin/vite"), ["build", "--config", configPath], {
  cwd: root,
  encoding: "utf8",
});
if (build.status !== 0) {
  console.error("reorder: could not build the renderer\n" + (build.stderr ?? "") + (build.stdout ?? ""));
  rmSync(work, { recursive: true, force: true });
  process.exit(1);
}

// 2. The page. Everything under measurement runs from inside the module, so the numbers are
//    the renderer's own, not an interop layer's.
writeFileSync(join(work, "index.html"), readFileSync(join(here, "reorder-bench.html"), "utf8"));

const server = createServer((request, response) => {
  const path = (request.url ?? "/").split("?")[0] ?? "/";
  // The bundle lands in `dist/` (Vite's outDir); the page is at the work root. Both are
  // served from one place so the page can import "/render.mjs" without knowing the layout.
  const file =
    path === "/" ? join(work, "index.html")
    : existsSync(join(work, path)) ? join(work, path)
    : join(work, "dist", path);
  if (path === "/favicon.ico") {
    // The browser asks for one on every page; a 404 for it is noise, not a result.
    response.writeHead(204);
    response.end();
    return;
  }
  if (!file.startsWith(work) || !existsSync(file) || statSync(file).isDirectory()) {
    response.writeHead(404, { "content-type": "text/plain" });
    response.end("not found");
    return;
  }
  response.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
  response.end(readFileSync(file));
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const origin = "http://127.0.0.1:" + String(server.address().port);

const profile = mkdtempSync(join(tmpdir(), "ui-kit-reorder-profile-"));
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    "--remote-debugging-port=0",
    "--user-data-dir=" + profile,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--disable-extensions",
    "--disable-sync",
    "--disable-gpu",
    "--hide-scrollbars",
    "about:blank",
  ],
  { stdio: ["ignore", "ignore", "pipe"] },
);
let chromeStderr = "";
chrome.stderr.on("data", (chunk) => {
  chromeStderr += String(chunk);
});

async function devToolsPort() {
  const file = join(profile, "DevToolsActivePort");
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (existsSync(file)) {
      const [port] = readFileSync(file, "utf8").split("\n");
      if (port !== undefined && port !== "") {
        return Number(port);
      }
    }
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error("Chrome did not open a debugging port:\n" + chromeStderr);
}

/** The same twenty-line CDP client the other browser gates use. */
function connect(url) {
  const socket = new WebSocket(url);
  let sequence = 0;
  const pending = new Map();
  const listeners = [];
  socket.addEventListener("message", (message) => {
    const payload = JSON.parse(String(message.data));
    if (payload.id !== undefined) {
      const slot = pending.get(payload.id);
      pending.delete(payload.id);
      if (payload.error !== undefined) {
        slot?.reject(new Error(payload.method + ": " + JSON.stringify(payload.error)));
      } else {
        slot?.resolve(payload.result);
      }
      return;
    }
    for (const listener of listeners) {
      listener(payload);
    }
  });
  const ready = new Promise((done, fail) => {
    socket.addEventListener("open", () => done(undefined));
    socket.addEventListener("error", () => fail(new Error("CDP socket failed")));
  });
  return {
    ready,
    on(listener) {
      listeners.push(listener);
    },
    send(method, params = {}, session) {
      sequence += 1;
      const id = sequence;
      socket.send(JSON.stringify({ id, method, params, ...(session === undefined ? {} : { sessionId: session }) }));
      return new Promise((done, fail) => pending.set(id, { resolve: done, reject: fail }));
    },
    close() {
      socket.close();
    },
  };
}

const problems = [];
let client;
let sessionId;

try {
  const port = await devToolsPort();
  const version = await fetch("http://127.0.0.1:" + String(port) + "/json/version").then((response) => response.json());
  client = connect(version.webSocketDebuggerUrl);
  await client.ready;

  const { targetId } = await client.send("Target.createTarget", { url: "about:blank" });
  ({ sessionId } = await client.send("Target.attachToTarget", { targetId, flatten: true }));
  const send = (method, params) => client.send(method, params, sessionId);

  client.on((payload) => {
    if (payload.method === "Runtime.exceptionThrown") {
      const detail = payload.params.exceptionDetails;
      problems.push("page error: " + String(detail.exception?.description ?? detail.text ?? "uncaught"));
    }
  });
  await send("Runtime.enable");
  await send("Page.enable");

  await send("Page.navigate", { url: origin + "/" });

  async function evaluate(expression) {
    const result = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      allowUnsafeEvalBlockedByCSP: true,
    });
    if (result.exceptionDetails !== undefined) {
      throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? "eval failed");
    }
    return result.result.value;
  }

  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (await evaluate("window.benchReady === true")) break;
    await new Promise((done) => setTimeout(done, 50));
  }
  if (!(await evaluate("window.benchReady === true"))) {
    const state = await evaluate("JSON.stringify({ url: location.href, hasHost: !!document.getElementById('host'), body: document.body.innerHTML.slice(0, 400) })");
    throw new Error("the bench page never became ready: " + String(state) + " problems: " + problems.join(" | "));
  }

  // The floors below are exact, not tunable: one move is one insert, a reversal is n - 1, and
  // an unchanged order is zero. A guard with slack here would let the defect back in by a
  // different route (an "almost minimal" pass that re-inserts a few hundred nodes).
  const sizes = [1000, 5000];
  const report = [];
  for (const count of sizes) {
    const result = await evaluate("window.runBench(" + String(count) + ")");
    report.push({ count, ...result });
    if (!result.correct) {
      problems.push(String(count) + " rows: the rendered order is wrong after the reversal");
    }
    if (result.oneMove.inserts !== 1) {
      problems.push(String(count) + " rows: one move issued " + String(result.oneMove.inserts) + " inserts, expected 1");
    }
    if (result.reverse.inserts !== count - 1) {
      problems.push(String(count) + " rows: a reversal issued " + String(result.reverse.inserts) + " inserts, expected " + String(count - 1));
    }
    if (result.noop.inserts !== 0) {
      problems.push(String(count) + " rows: an unchanged order issued " + String(result.noop.inserts) + " inserts, expected 0");
    }
    // A floor on time as a smoke test, loose enough not to fail on a slower machine and tight
    // enough to catch a return to the quadratic loop (which measured 46ms at 5,000 rows).
    if (count === 5000 && result.reverse.ms > 25) {
      problems.push("5000 rows: a reversal took " + String(result.reverse.ms) + "ms, over the 25ms ceiling");
    }
  }

  if (report.length > 0) {
    console.log("reorder: keyed reorder in Chrome");
    for (const row of report) {
      console.log(
        "  " + String(row.count).padStart(5) + " rows  " +
        "one move " + String(row.oneMove.inserts).padStart(4) + " inserts " + String(row.oneMove.ms).padStart(6) + "ms  " +
        "reversal " + String(row.reverse.inserts).padStart(4) + " inserts " + String(row.reverse.ms).padStart(6) + "ms  " +
        "no-op " + String(row.noop.inserts) + " inserts",
      );
    }
  }
} finally {
  try {
    client?.close();
  } catch {
    // The socket dies with the process.
  }
  chrome.kill("SIGKILL");
  server.close();
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // Temp directories the OS will reclaim.
  }
}

if (problems.length > 0) {
  console.log("reorder: " + String(problems.length) + " problem(s)");
  for (const problem of problems) console.log("  - " + problem);
  process.exitCode = 1;
}
