#!/usr/bin/env node
// Profiles one scenario side with the V8 sampling profiler, on an unminified build, and prints
// the functions with the most self time in each timed region (pointer moves, keyboard steps,
// a fling). Its numbers are not reported: the profiler slows the page down. Use it to name
// what limits a number before trusting it.
//
//   node profile.mjs dnd-list-1000 dnd-list/bevelo
//   node profile.mjs virtual-100k-fixed virtual/tanstack --throttle 1

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildApp } from "./lib/build.mjs";
import { launch, openRun, serve } from "./lib/browser.mjs";
import { scenarios } from "./lib/scenarios.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const [id, side] = process.argv.slice(2);
const at = process.argv.indexOf("--throttle");
const throttle = at === -1 ? 4 : Number(process.argv[at + 1]);
const scenario = scenarios.find((s) => s.id === id);
if (scenario === undefined || !scenario.sides.includes(side)) {
  console.error(`usage: node profile.mjs <scenario> <side> [--throttle n]\n${scenarios.map((s) => `  ${s.id}: ${s.sides.join(", ")}`).join("\n")}`);
  process.exit(1);
}

function selfTimes(profile) {
  const dt = profile.timeDeltas.reduce((a, b) => a + b, 0) / profile.samples.length / 1000;
  const byId = new Map(profile.nodes.map((node) => [node.id, node]));
  const self = new Map();
  for (const sample of profile.samples) {
    const { callFrame } = byId.get(sample);
    const key = `${callFrame.functionName || "(anonymous)"} ${callFrame.url.split("/").pop()}:${callFrame.lineNumber + 1}`;
    self.set(key, (self.get(key) ?? 0) + dt);
  }
  return [...self].sort((a, b) => b[1] - a[1]);
}

const outDir = join(root, "results", "profile-build");
await buildApp(root, { minify: false, outDir });
mkdirSync(join(root, "results"), { recursive: true });
const server = await serve(outDir);
const browser = await launch();
try {
  const run = await openRun(browser, server.origin, `f=${encodeURIComponent(side)}&${scenario.query}`, throttle);
  await run.cdp.send("Profiler.enable");
  await run.cdp.send("Profiler.setSamplingInterval", { interval: 100 });
  const regions = new Map();
  run.probe = {
    start: () => run.cdp.send("Profiler.start"),
    stop: async (label) => regions.set(label, (await run.cdp.send("Profiler.stop")).profile),
  };
  await scenario.run(run);
  for (const [label, profile] of regions) {
    writeFileSync(join(root, "results", `${id}-${side.replace("/", "-")}-${label}.cpuprofile`), JSON.stringify(profile));
    const rows = selfTimes(profile);
    const busy = rows.filter(([key]) => !key.startsWith("(idle)")).reduce((a, [, ms]) => a + ms, 0);
    console.log(`\n${id} ${side}, last ${label} region: ${busy.toFixed(0)} ms busy, throttle ${throttle}x`);
    for (const [key, ms] of rows.slice(0, 22)) console.log(`  ${ms.toFixed(1).padStart(8)} ms  ${key}`);
  }
  await run.close();
} finally {
  await browser.close();
  await server.close();
}
