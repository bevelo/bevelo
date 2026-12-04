// The browser side of the driver: a static server over the built fixture app, Chrome through
// Playwright, and the CDP calls each run reads its numbers from.

import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright";

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };

/** Serves `dir` on a free port; resolves with its origin and a close function. */
export async function serve(dir) {
  const server = createServer((req, res) => {
    const path = normalize(new URL(req.url, "http://x").pathname).replace(/^\/+/, "");
    const file = join(dir, path === "" ? "index.html" : path);
    if (!file.startsWith(dir) || !existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
    res.end(readFileSync(file));
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((done) => server.close(done)) };
}

/**
 * Chrome when it is installed (the channel the e2e suite runs), else Playwright's Chromium.
 * Headless, with the flags that keep a background page from being throttled.
 */
export async function launch() {
  const args = ["--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows"];
  try {
    return await chromium.launch({ channel: "chrome", headless: true, args });
  } catch {
    return await chromium.launch({ headless: true, args });
  }
}

export const VIEWPORT = { width: 1280, height: 1000 };

/**
 * A fresh context and page for one run, CPU-throttled by `throttle` before the fixture loads,
 * so every run starts cold and the same way.
 */
export async function openRun(browser, origin, query, throttle) {
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle });
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(`${origin}/?${query}`);
  await page.waitForFunction(() => window.__bench !== undefined, null, { timeout: 30000 });
  const mountMs = await page.evaluate(() => window.__bench.ready);
  return { page, cdp, errors, mountMs, close: () => context.close() };
}

/** Cumulative main-thread counters, in ms and counts. */
export async function counters(cdp) {
  const { metrics } = await cdp.send("Performance.getMetrics");
  const m = Object.fromEntries(metrics.map(({ name, value }) => [name, value]));
  return {
    script: m.ScriptDuration * 1000,
    layout: m.LayoutDuration * 1000,
    style: m.RecalcStyleDuration * 1000,
    task: m.TaskDuration * 1000,
    layouts: m.LayoutCount,
    styles: m.RecalcStyleCount,
    heap: m.JSHeapUsedSize,
    nodes: m.Nodes,
  };
}

/** What changed between two counter reads: script + style + layout ms, and the counts. */
export function delta(a, b) {
  return {
    busy: b.script - a.script + (b.layout - a.layout) + (b.style - a.style),
    script: b.script - a.script,
    layout: b.layout - a.layout + (b.style - a.style),
    layouts: b.layouts - a.layouts,
    styles: b.styles - a.styles,
  };
}

/** JS heap after a full GC, in MB. */
export async function heapMB(cdp) {
  await cdp.send("HeapProfiler.collectGarbage");
  return (await counters(cdp)).heap / 1048576;
}

export const frame = (page) => page.evaluate(() => window.__bench.frame());
