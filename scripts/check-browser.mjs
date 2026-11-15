#!/usr/bin/env node
// The browser gate: real Chrome, real layout, real pointer events.
//
// Everything else in this repo runs in jsdom, which has no layout: a slider's
// geometry, a dialog's box, an SVG's bounding box and a modal's inert backdrop are
// all zero or absent there. That is why the SVG namespace bug lived through 2,600
// passing tests — the markup was "correct" and the pixels were empty.
//
// No dependency: Chrome is driven over the DevTools protocol with the WebSocket
// client Node already has, and the static build is served by a twenty-line
// http server. Playwright would be nicer and is not installable offline; this
// covers the four things only a browser can answer.
//
// Run after `pnpm build` (it needs apps/docs/dist): `pnpm check:browser`.

import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const here = fileURLToPath(new URL(".", import.meta.url));
const dist = resolve(here, "..", "apps", "docs", "dist");
const CHROME =
  process.env.CHROME_PATH ??
  [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].find((candidate) => existsSync(candidate));

if (!existsSync(dist)) {
  console.log("browser: apps/docs/dist is missing — run `pnpm build` first");
  process.exit(1);
}
if (CHROME === undefined) {
  console.log("browser: no Chrome found (set CHROME_PATH)");
  process.exit(1);
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

/** A file for a path: `/x` is `x.html`, `/x/` is `x/index.html`, `/` is index. */
function fileFor(pathname) {
  const clean = normalize(decodeURIComponent(pathname.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
  const candidates = [
    join(dist, clean),
    join(dist, clean + ".html"),
    join(dist, clean, "index.html"),
    join(dist, "404.html"),
  ];
  for (const candidate of candidates) {
    if (!candidate.startsWith(dist)) {
      continue;
    }
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return undefined;
}

const server = createServer((request, response) => {
  const file = fileFor(request.url ?? "/");
  if (file === undefined) {
    response.writeHead(404, { "content-type": MIME[".html"] });
    response.end("not found");
    return;
  }
  response.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
  response.end(readFileSync(file));
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const origin = "http://127.0.0.1:" + String(server.address().port);

const profile = mkdtempSync(join(tmpdir(), "ui-kit-browser-"));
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
    "--window-size=1280,900",
    "about:blank",
  ],
  { stdio: ["ignore", "ignore", "pipe"] },
);

let chromeStderr = "";
chrome.stderr.on("data", (chunk) => {
  chromeStderr += String(chunk);
});

/** Waits for the port file Chrome writes once the debugger is listening. */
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

/** A very small CDP client: one socket, one id counter, one promise per call. */
function connect(url) {
  const socket = new WebSocket(url);
  let sequence = 0;
  const pending = new Map();
  const listeners = [];
  socket.addEventListener("message", (message) => {
    const payload = JSON.parse(String(message.data));
    if (payload.id !== undefined) {
      const entry = pending.get(payload.id);
      pending.delete(payload.id);
      if (payload.error !== undefined) {
        entry?.reject(new Error(payload.method + ": " + JSON.stringify(payload.error)));
      } else {
        entry?.resolve(payload.result);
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
    send(method, params = {}, sessionId) {
      sequence += 1;
      const id = sequence;
      const message = { id, method, params, ...(sessionId === undefined ? {} : { sessionId }) };
      socket.send(JSON.stringify(message));
      return new Promise((done, fail) => {
        pending.set(id, { resolve: done, reject: fail });
      });
    },
    close() {
      socket.close();
    },
  };
}

const problems = [];
let client;
let sessionId;
const errors = [];

try {
  const port = await devToolsPort();
  // The browser endpoint names itself: the path includes an id, and guessing it
  // is what a hand-written URL gets wrong.
  const version = await fetch("http://127.0.0.1:" + String(port) + "/json/version").then((response) =>
    response.json(),
  );
  client = connect(version.webSocketDebuggerUrl);
  await client.ready;

  const { targetId } = await client.send("Target.createTarget", { url: "about:blank" });
  ({ sessionId } = await client.send("Target.attachToTarget", { targetId, flatten: true }));

  const send = (method, params) => client.send(method, params, sessionId);
  client.on((payload) => {
    if (payload.method === "Runtime.exceptionThrown") {
      const detail = payload.params.exceptionDetails;
      errors.push(detail.exception?.description ?? detail.text ?? "uncaught exception");
    }
    if (payload.method === "Runtime.consoleAPICalled" && payload.params.type === "error") {
      errors.push(payload.params.args.map((arg) => arg.value ?? arg.description ?? "").join(" "));
    }
    if (payload.method === "Log.entryAdded" && payload.params.entry.level === "error") {
      errors.push(payload.params.entry.text);
    }
  });
  await send("Page.enable", {});
  await send("Runtime.enable", {});
  await send("Log.enable", {});
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1280,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });

  let loaded;
  client.on((payload) => {
    if (payload.method === "Page.loadEventFired" && payload.sessionId === sessionId) {
      loaded?.();
    }
  });

  /** Loads a docs route, waits for its markup, and lets the examples mount. */
  async function open(path, readySelector) {
    errors.length = 0;
    const navigation = new Promise((done) => {
      loaded = done;
    });
    await send("Page.navigate", { url: origin + path });
    await Promise.race([
      navigation,
      new Promise((done) => setTimeout(done, 10_000)),
    ]);
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      const { result } = await send("Runtime.evaluate", {
        expression: `document.querySelector(${JSON.stringify(readySelector)}) !== null`,
        returnByValue: true,
      });
      if (result.value === true) {
        // One frame for the layout the examples do in their mount effects.
        await evaluate("new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))");
        return;
      }
      await new Promise((done) => setTimeout(done, 100));
    }
    throw new Error(`"${readySelector}" never appeared on ${path}`);
  }

  async function evaluate(expression) {
    const { result, exceptionDetails } = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    });
    if (exceptionDetails !== undefined) {
      throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    }
    return result.value;
  }

  function check(label, condition, detail) {
    if (!condition) {
      problems.push(label + (detail === undefined ? "" : ": " + detail));
    }
  }

  // 1. Icons are real SVG and paint. jsdom reports a namespace it never checked
  //    and a bounding box of zero, so this is the assertion that failed silently
  //    for the whole life of the icons package.
  await open("/components/checkbox", "svg");
  const icons = await evaluate(`
    [...document.querySelectorAll("svg")].map((svg) => ({
      namespace: svg.namespaceURI,
      width: Math.round(svg.getBBox().width),
      height: Math.round(svg.getBBox().height),
      box: Math.round(svg.getBoundingClientRect().width),
    }))
  `);
  check("icons: at least one svg on the page", icons.length > 0, String(icons.length));
  for (const icon of icons) {
    check(
      "icons: svg is in the SVG namespace",
      icon.namespace === "http://www.w3.org/2000/svg",
      icon.namespace,
    );
    check("icons: svg paints a box", icon.width > 0, JSON.stringify(icon));
  }
  check("page: no console errors", errors.length === 0, errors.join(" | "));

  // 2. A slider dragged with real pointer coordinates. This is the only check in
  //    the repo that proves the geometry works, because jsdom has no boxes.
  await open("/components/slider", '[role="slider"]');
  const before = await evaluate(`
    (() => {
      const slider = document.querySelector('[role="slider"]');
      const box = slider.getBoundingClientRect();
      return { value: Number(slider.getAttribute("aria-valuenow")), x: box.x, y: box.y, width: box.width, height: box.height };
    })()
  `);
  check("slider: has a box", before.width > 0 && before.height > 0, JSON.stringify(before));
  const y = Math.round(before.y + before.height / 2);
  const startX = Math.round(before.x + before.width * 0.2);
  const endX = Math.round(before.x + before.width * 0.9);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: startX, y, button: "left", clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: endX, y, button: "left" });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: endX, y, button: "left", clickCount: 1 });
  await evaluate("new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))");
  const after = await evaluate(`
    Number(document.querySelector('[role="slider"]').getAttribute("aria-valuenow"))
  `);
  check("slider: dragging right raises the value", after > before.value, `${before.value} -> ${after}`);
  check("page: no console errors", errors.length === 0, errors.join(" | "));

  // 3. A modal dialog: a real box, an inert background, Escape closes it and puts
  //    focus back on the trigger. jsdom has no inert semantics at all.
  await open("/components/dialog", "button");
  // Clicking is one step and measuring is another: React flushes the host's state
  // after the handler returns, so reading in the same task would measure the old
  // tree. A frame is also what the panel's entry animation needs.
  const clicked = await evaluate(`
    (() => {
      const trigger = [...document.querySelectorAll("button")].find((button) =>
        /^open\\b/i.test((button.textContent ?? "").trim()),
      );
      if (!trigger) {
        return {
          trigger: false,
          buttons: [...document.querySelectorAll("button")].slice(0, 24).map((button) => (button.textContent ?? "").trim().slice(0, 40)),
        };
      }
      trigger.focus();
      trigger.click();
      return { trigger: true };
    })()
  `);
  await evaluate("new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))");
  const opened = await evaluate(`
    (() => {
      const panel = document.querySelector('[role="dialog"]:not([hidden])');
      const box = panel === null ? null : panel.getBoundingClientRect();
      return {
        trigger: ${clicked.trigger === true},
        panelId: panel?.id ?? null,
        focusInside: panel === null ? false : panel.contains(document.activeElement),
        box: box === null ? null : { width: Math.round(box.width), height: Math.round(box.height) },
        inertSiblings: [...document.body.children].filter((child) => child.hasAttribute("inert")).length,
        overflow: getComputedStyle(document.documentElement).overflow,
        dialogs: [...document.querySelectorAll('[role="dialog"]')].filter((candidate) => !candidate.hidden).length,
      };
    })()
  `);
  check("dialog: a trigger exists", opened.trigger === true, JSON.stringify(opened));
  check(
    "dialog: the panel is visible",
    (opened.box?.width ?? 0) > 0 && (opened.box?.height ?? 0) > 0,
    JSON.stringify({ box: opened.box, openDialogs: opened.dialogs, panel: opened.panelId }),
  );
  check("dialog: focus moved inside the panel", opened.focusInside === true);
  check("dialog: the page behind is inert", opened.inertSiblings > 0, String(opened.inertSiblings));
  check("dialog: page scroll is locked", opened.overflow === "hidden", opened.overflow);

  await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await evaluate("new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))");
  const closed = await evaluate(`
    (() => {
      const panel = document.getElementById(${JSON.stringify(opened.panelId ?? "")});
      return {
        hidden: panel === null || panel.hidden || panel.getBoundingClientRect().width === 0,
        inertSiblings: [...document.body.children].filter((child) => child.hasAttribute("inert")).length,
        focusIsTrigger: /^open\\b/i.test((document.activeElement?.textContent ?? "").trim()),
        mismatchedIds: [...document.querySelectorAll("[aria-controls]")].filter(
          (element) => document.getElementById(element.getAttribute("aria-controls")) === null,
        ).length,
      };
    })()
  `);
  check("dialog: Escape closes it", closed.hidden === true, JSON.stringify(closed));
  check("dialog: the page becomes interactive again", closed.inertSiblings === 0, String(closed.inertSiblings));
  check("dialog: focus returns to the trigger", closed.focusIsTrigger === true);
  // The a11y gate in jsdom checks this on the mounted tree; here it is the tree a
  // browser actually has after a live open/close cycle.
  check("dialog: every aria-controls resolves", closed.mismatchedIds === 0, String(closed.mismatchedIds));
  check("page: no console errors", errors.length === 0, errors.join(" | "));
} catch (error) {
  problems.push("browser run failed: " + (error instanceof Error ? error.message : String(error)));
} finally {
  try {
    client?.close();
  } catch {
    // The socket is going away with the process anyway.
  }
  chrome.kill("SIGKILL");
  server.close();
  // Chrome writes into the profile while it is dying; a failed cleanup is not a
  // test result.
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // A temp directory the OS will clean up.
  }
}

if (problems.length > 0) {
  console.log(`browser: ${problems.length} problem(s)\n`);
  for (const problem of problems) {
    console.log("  - " + problem);
  }
  process.exitCode = 1;
} else {
  console.log("browser: icons paint, a drag moves the slider, a modal inerts the page, Escape restores it");
}
