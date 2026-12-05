#!/usr/bin/env node
// The agent parity gate: one example, the same kit components for an agent in
// every framework.
//
// An agent operates a page through `@bevelo/core/agent`, which only sees a kit
// component that its adapter registered: an unregistered render is a plain role
// with no `[component]` tag and no actions, so an agent cannot drive it by name.
// The registration happens inside each adapter, so one adapter can drop it while
// the others keep it, and no unit suite compares adapters with each other.
//
// This gate loads every playground fixture in every framework it has, in Chrome,
// with `?agent`, takes the agent snapshot, and fails when the registered
// components or their action names differ from React's fixture of the same
// example variant. A framework whose fixture mounts another variant shows other
// content, so it is not compared.
//
// Run after `pnpm build:apps` (it serves apps/playground/dist), or against a
// running playground with `--base http://localhost:<port>`. `--only a,b` limits
// the run to those components.
import { chromium } from "playwright";
import { createServer } from "node:http";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const dist = join(root, "apps/playground/dist");
const fixturesRoot = join(root, "apps/playground/src/fixtures");
const FRAMEWORKS = ["react", "vue", "solid", "svelte", "web"];

/**
 * Fixtures whose example is not the same in one framework as in React, by
 * `<fixture>:<framework>`, each with why. The difference is in the example, not
 * in the adapter's registration, so the entry goes when the example is ported.
 * An entry that no longer differs fails the gate, so the list only shrinks.
 */
const DIVERGENT = new Map([
  ...["vue", "solid", "svelte"].map((framework) => [
    `button-group:${framework}`,
    "only React ships ButtonGroup; this example writes its role=group by hand",
  ]),
  ...["vue", "solid", "svelte", "web"].flatMap((framework) => [
    [`date-input:${framework}`, "React's example is the segmented DateInput inside a Field, which only React has"],
    [`time-input:${framework}`, "React's TimeInput is segmented, which only React has; its segments are spinbuttons, not the primitive"],
    [`password-input:${framework}`, "React's example composes PasswordInput inside a Field; its composed root does not drive the primitive"],
    [`image-cropper:${framework}`, "React's example adds an aspect-ratio Select the other examples do not have"],
    [`input:${framework}`, "React's example is an InputGroup with a clear button inside a Field; this one is a plain input"],
    [`label:${framework}`, "React's example labels a radio group; this one labels a text input"],
    [`preferences:${framework}`, "React's example switches the view with buttons; this one with a SegmentedControl"],
    [`carousel:${framework}`, "React's Carousel is built on the scroll-snap carousel-scroll primitive; this one keeps the translated-track carousel"],
    [`navigation-menu:${framework}`, "React's example composes the parts, which follow the disclosure-navigation pattern: a list of buttons and links with no menubar or menuitem roles. This one renders from `items`, which keeps the menubar pattern"],
  ]),
  ...["vue", "solid", "svelte"].map((framework) => [
    `scroll-area:${framework}`,
    "React's scroll area is the native-scroller redesign, whose agent actions are scrollToEnd and scrollToStart; this one keeps scrollTo",
  ]),
  ["context-menu:web","the web example opens its menu only on a context-menu gesture; React's opens on load"],
  ["input-group:web", "the web example has no input or button inside the group"],
  ["sheet:web", "the web example has no trigger button and opens no sheet on load"],
  ["item:web", "the web example puts an Open button in the item; React's has no control, so no role an agent sees"],
]);

const argument = (flag) => {
  const index = process.argv.indexOf(flag);
  return index === -1 ? undefined : process.argv[index + 1];
};
const only = argument("--only")?.split(",");
let origin = argument("--base");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
};

let server;
if (origin === undefined) {
  if (!existsSync(dist)) {
    console.log("agent-parity: apps/playground/dist is missing — run `pnpm build:apps` first");
    process.exit(1);
  }
  server = createServer((request, response) => {
    const path = normalize(decodeURIComponent((request.url ?? "/").split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    let file = join(dist, path);
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(dist, "index.html");
    response.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    response.end(readFileSync(file));
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  origin = "http://127.0.0.1:" + String(server.address().port);
}

/** Every fixture the playground generates: framework to the variant it mounts. */
function fixtures() {
  return readdirSync(fixturesRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && (only === undefined || only.includes(entry.name)))
    .map((entry) => {
      const files = readdirSync(join(fixturesRoot, entry.name));
      const variants = {};
      for (const framework of FRAMEWORKS) {
        const file = files.find((name) => name.startsWith(framework + "."));
        if (file === undefined) continue;
        const source = readFileSync(join(fixturesRoot, entry.name, file), "utf8");
        variants[framework] = /variant: "([^"]+)"/.exec(source)?.[1];
      }
      return { component: entry.name, variants };
    })
    .sort((a, b) => a.component.localeCompare(b.component));
}

/**
 * The kit components an agent sees on the page: component name to the union of
 * the action names its live instances publish. A component that left the page
 * is memory, not something an agent can drive, so it is not counted.
 */
async function registered(page, component, framework) {
  page.errors = [];
  await page.goto(`${origin}/?fixture=${component}&framework=${framework}&agent`);
  await page.waitForFunction(
    () =>
      window.bevelo !== undefined &&
      (document.body.dataset.mounted !== undefined ||
        document.body.dataset.fixtureError !== undefined ||
        document.body.dataset.missingFixture !== undefined),
    null,
    { timeout: 30_000 },
  );
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 100)))),
  );
  const result = await page.evaluate(() => {
    const failure = document.body.dataset.fixtureError ?? document.body.dataset.missingFixture;
    if (failure !== undefined) {
      return { error: failure || "fixture failed to mount" };
    }
    const found = {};
    const walk = (node) => {
      if (node.component !== undefined && node.offPage !== true) {
        const actions = new Set(found[node.component] ?? []);
        for (const action of node.actions ?? []) actions.add(action);
        found[node.component] = [...actions].sort();
      }
      for (const child of node.children ?? []) walk(child);
    };
    walk(window.bevelo.snapshot().tree);
    return { components: found };
  });
  return page.errors.length === 0 ? result : { ...result, pageError: page.errors[0] };
}

/** One fixture's registrations, loaded a second time if the first load was cut short. */
async function load(page, component, framework) {
  try {
    return await registered(page, component, framework);
  } catch {
    try {
      return await registered(page, component, framework);
    } catch (error) {
      return { error: String(error).split("\n")[0] };
    }
  }
}

/** The differences between one framework's registrations and React's. */
function diff(reference, other) {
  const problems = [];
  for (const name of Object.keys(reference)) {
    if (!(name in other)) {
      problems.push(`[${name}] is not registered`);
      continue;
    }
    const missing = reference[name].filter((action) => !other[name].includes(action));
    const extra = other[name].filter((action) => !reference[name].includes(action));
    if (missing.length > 0) problems.push(`[${name}] lacks actions ${missing.join(", ")}`);
    if (extra.length > 0) problems.push(`[${name}] adds actions ${extra.join(", ")}`);
  }
  for (const name of Object.keys(other)) {
    if (!(name in reference)) problems.push(`[${name}] is registered only here`);
  }
  return problems;
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
const jobs = fixtures();
const failures = [];
const divergent = [];
let compared = 0;
let otherVariant = 0;

async function worker() {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  page.errors = [];
  page.on("pageerror", (error) => page.errors.push(error.message.split("\n")[0]));
  for (let job = jobs.shift(); job !== undefined; job = jobs.shift()) {
    const results = {};
    for (const framework of Object.keys(job.variants)) {
      results[framework] = await load(page, job.component, framework);
      const { error, pageError } = results[framework];
      if (error !== undefined) {
        failures.push(`${job.component} (${framework}): ${error}`);
      }
      if (pageError !== undefined) {
        failures.push(`${job.component} (${framework}): page error: ${pageError}`);
      }
    }
    const reference = results.react?.components;
    if (reference === undefined) continue;
    for (const framework of Object.keys(job.variants)) {
      const result = results[framework].components;
      if (framework === "react" || result === undefined) continue;
      if (job.variants[framework] !== job.variants.react) {
        otherVariant += 1;
        continue;
      }
      compared += 1;
      const key = `${job.component}:${framework}`;
      const problems = diff(reference, result);
      if (DIVERGENT.has(key)) {
        divergent.push(key);
        if (problems.length === 0) {
          failures.push(`${job.component} (${framework}): registers like React now; remove "${key}" from DIVERGENT`);
        }
        continue;
      }
      for (const problem of problems) {
        failures.push(`${job.component} (${framework} vs react): ${problem}`);
      }
    }
  }
  await page.close();
}

try {
  await Promise.all(Array.from({ length: 6 }, worker));
} finally {
  await browser.close();
  server?.close();
}

if (failures.length > 0) {
  console.log(`agent-parity: ${failures.length} difference(s)`);
  for (const failure of failures.sort()) console.log("  " + failure);
  process.exit(1);
}
console.log(
  `agent-parity: ${compared - divergent.length} framework render(s) register the same components and actions as React ` +
    `(${divergent.length} divergent example(s) listed, ${otherVariant} on another variant)`,
);
