#!/usr/bin/env node
// Parses and bundles the styles package with lightningcss.
//
// It uses the lightningcss library the workspace already depends on (nested
// under .pnpm) with bundle + minify. A file that parses is not
// necessarily a file that paints, so this only catches the mechanical failures
// (syntax, unknown at-rules, unbalanced blocks); the visual check is described in
// the styles package's README.

import { createRequire } from "node:module";
import { readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const entries = [
  join(root, "packages/styles/src/index.css"),
  // The examples' layer: tokens, base rules and the per-component stylesheets.
  // It is imported by the docs app and the playground, so a syntax error here
  // breaks both; bundling it from its one entry point covers every file,
  // including examples/styles/components/*.css.
  join(root, "examples/styles/index.css"),
  // The playground's experiment gallery stylesheet and its per-group imports.
  join(root, "examples/experiments/experiments.css"),
];

/** The library is a transitive dependency, so it lives under .pnpm, not .bin. */
function loadLightningcss() {
  const store = join(root, "node_modules/.pnpm");
  if (!existsSync(store)) {
    return undefined;
  }
  for (const entryName of readdirSync(store)) {
    if (!entryName.startsWith("lightningcss@")) {
      continue;
    }
    const candidate = join(store, entryName, "node_modules/lightningcss");
    if (existsSync(candidate)) {
      try {
        return require(candidate);
      } catch {
        continue;
      }
    }
  }
  return undefined;
}

const lightningcss = loadLightningcss();
if (lightningcss === undefined) {
  console.log("css: lightningcss is not installed, skipping");
  process.exit(0);
}

for (const entry of entries) {
  const label = entry.slice(root.length + 1);
  try {
    const result = lightningcss.bundle({ filename: entry, minify: true });
    if (result.warnings.length > 0) {
      console.error("css: warnings in " + label);
      for (const warning of result.warnings) {
        console.error("  - " + warning.message);
      }
      process.exit(1);
    }
    console.log("css: " + label + " bundles cleanly (" + result.code.length + " bytes minified)");
  } catch (error) {
    console.error("css: failed to parse " + label);
    console.error("  " + (error instanceof Error ? error.message : String(error)));
    process.exit(1);
  }
}
