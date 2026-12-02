#!/usr/bin/env node
// The dependency direction, checked instead of described.
//
// The architecture says a foundation never depends on a domain, a domain never
// depends on the component kernel, and only a bridge package depends on an adapter. Until now
// nothing enforced it: no script read package.json, so a wrong import would have been
// caught by review or by nobody.
//
// The rule is layered rather than a matrix of every pair:
//
//   tier 0  runtime, date, icons, styles          foundations — no internal deps
//   tier 1  motion, virtual, dnd, date-fns        engines — tier 0 only
//   tier 2  core                                  the kernel — tiers 0-1
//   tier 3  shortcuts, testing, web               above the kernel — tiers 0-2
//   tier 4  react, solid, svelte, vue             adapters — anything below
//   tier 5  react-compat                          bridges over an adapter — anything below
//
// An edge may only point to a strictly lower tier, except for the few edges listed in
// SAME_TIER, which exist because one engine extends another (dnd is drag plus
// ordering, and drag is a motion primitive). A package missing from the tiers is an
// error, so adding a package forces the decision to be made explicitly.

import { readdirSync, readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const packagesDir = join(root, "packages");

const TIERS = {
  0: ["runtime", "date", "icons", "styles"],
  1: ["motion", "virtual", "dnd", "date-fns", "dom"],
  2: ["core"],
  // canvas sits here rather than beside the engines: it needs the geometry, hit test and
  // dirty-rect algebra core owns, and copying them into a tier-1 package would be the
  // "fourth spelling of a rectangle" the canvas foundation exists to prevent. Nothing at
  // tier 2 or below may depend on it, which is the right shape — a component that wants a
  // canvas is a tier-4 adapter or an app.
  3: ["shortcuts", "testing", "web", "canvas"],
  4: ["react", "solid", "svelte", "vue"],
  5: ["react-compat"],
};

/** Edges that point at the same tier, and why they are allowed to. */
const SAME_TIER = new Map([
  // dnd is the drag primitive from motion plus geometry, collision and ordering.
  // Keeping them independent would mean two drag implementations and two settle paths,
  // which is exactly the duplication this engine exists to remove.
  ["dnd->motion", "drag is a motion primitive; dnd adds geometry and ordering"],
  // testing is dev-only tooling: nothing it exports ships in a build. web uses
  // its checkServer to verify the elements' hydration contract in tests, so the
  // edge exists only in devDependencies and carries no runtime weight.
  ["web->testing", "dev-only test tooling; verifies the hydration contract, never shipped"],
]);

const tierOf = new Map();
for (const [tier, names] of Object.entries(TIERS)) {
  for (const name of names) {
    if (tierOf.has(name)) {
      console.error(`check-deps: ${name} is listed in two tiers`);
      process.exit(1);
    }
    tierOf.set(name, Number(tier));
  }
}

const manifests = new Map();
for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const manifestPath = join(packagesDir, entry.name, "package.json");
  if (!existsSync(manifestPath)) continue;
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const deps = Object.keys({
    ...manifest.dependencies,
    ...manifest.peerDependencies,
    ...manifest.devDependencies,
  })
    .filter((name) => name.startsWith("@bevelo/"))
    .map((name) => name.slice("@bevelo/".length));
  manifests.set(entry.name, { manifest, deps });
}

const problems = [];
for (const [name, { deps }] of manifests) {
  if (!tierOf.has(name)) {
    problems.push(`${name}: has no tier in scripts/check-deps.mjs — add it to TIERS so its direction is a decision`);
    continue;
  }
  for (const dep of deps) {
    if (!tierOf.has(dep)) {
      problems.push(`${name}: depends on ${dep}, which has no tier`);
      continue;
    }
    if (tierOf.get(dep) < tierOf.get(name)) continue;
    if (SAME_TIER.has(`${name}->${dep}`)) continue;
    problems.push(`${name} (tier ${tierOf.get(name)}) must not depend on ${dep} (tier ${tierOf.get(dep)})`);
  }
}

// A tier rule makes a cycle impossible, but an explicit cycle check is what turns
// "impossible by construction" into a fact about this tree.
const visiting = new Set();
const visited = new Set();
const walk = (name, path) => {
  if (visited.has(name)) return;
  if (visiting.has(name)) {
    problems.push(`dependency cycle: ${[...path, name].join(" -> ")}`);
    return;
  }
  visiting.add(name);
  for (const dep of manifests.get(name)?.deps ?? []) {
    if (manifests.has(dep)) walk(dep, [...path, name]);
  }
  visiting.delete(name);
  visited.add(name);
};
for (const name of manifests.keys()) walk(name, []);

if (problems.length > 0) {
  console.error("Dependency direction:");
  for (const problem of problems) console.error("  - " + problem);
  process.exit(1);
}

const summary = Object.entries(TIERS).map(([tier, names]) => `  tier ${tier}  ${names.join(", ")}`).join("\n");
console.log("deps: every edge points the right way\n" + summary);
