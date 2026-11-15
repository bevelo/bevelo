#!/usr/bin/env node
// Parses and bundles the styles package with lightningcss.
//
// The CLI (lightningcss-cli) is not installed and is not in the offline store, so
// this uses the library the workspace already depends on (nested under .pnpm),
// with the options a CLI run would use: bundle + minify. A file that parses is not
// necessarily a file that paints, so this only catches the mechanical failures
// (syntax, unknown at-rules, unbalanced blocks); the visual check is described in
// the styles package's README.

import { createRequire } from "node:module";
import { readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const entry = join(root, "packages/styles/src/index.css");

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

try {
  const result = lightningcss.bundle({ filename: entry, minify: true });
  if (result.warnings.length > 0) {
    console.error("css: warnings");
    for (const warning of result.warnings) {
      console.error("  - " + warning.message);
    }
    process.exit(1);
  }
  console.log("css: @ui-kit/styles bundles cleanly (" + result.code.length + " bytes minified)");
} catch (error) {
  console.error("css: failed to parse " + entry);
  console.error("  " + (error instanceof Error ? error.message : String(error)));
  process.exit(1);
}
