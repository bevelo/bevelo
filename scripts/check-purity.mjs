#!/usr/bin/env node
// The engine's purity rule, checked instead of described.
//
// The architecture puts the maths in `src/pure` and the DOM in `src/live` so that
// every decision — a segment, a policy, an interpolation — can be tested in node
// with a fake clock. That only holds if the boundary is enforced. One eagerly
// evaluated `document` reference in a pure module and the package's node tests start
// needing jsdom, which is how a "pure" package quietly stops being one. The same
// holds in reverse for the direction of a dependency: a package that imports upward
// is a package that cannot be tested alone.
//
// This lives in scripts/ rather than in a package's test suite for the same reason
// check:deps does: it is a rule about the tree, and a rule about the tree cannot be
// enforced by a suite that only runs in one package — or by a suite whose own
// imports need node types the package deliberately does not have.

import { readdirSync, readFileSync, existsSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const packagesDir = join(root, "packages");

/**
 * Packages with a pure/live split. `pureMay` lists the exact package specifiers pure
 * code may import; `liveMay` lists packages live code may import, each with any of its
 * subpaths.
 */
const SPLITS = [
  { pkg: "runtime", pure: "src/pure", live: "src", pureMay: [], liveMay: [] },
  { pkg: "motion", pure: "src/pure", live: "src/live", pureMay: ["@bevelo/runtime/geometry"], liveMay: ["@bevelo/runtime"] },
  {
    pkg: "dnd",
    pure: "src/pure",
    live: "src/live",
    pureMay: ["@bevelo/runtime/geometry"],
    liveMay: ["@bevelo/runtime", "@bevelo/motion"],
  },
  { pkg: "virtual", pure: "src/pure", live: "src/live", pureMay: ["@bevelo/runtime/geometry"], liveMay: ["@bevelo/runtime"] },
];

/** Whether `specifier` is one of `packages` or a subpath of one. */
function withinPackages(specifier, packages) {
  return packages.some((name) => specifier === name || specifier.startsWith(name + "/"));
}

/** Packages that must import no other package at all. */
const FOUNDATIONS = ["runtime", "date", "icons", "styles"];

/**
 * Primitives held to the DOM-free boundary: a listed file may not reference an
 * element type, a DOM global, or the live binding packages. A primitive is
 * listed once its adapter owns those facts and effects.
 */
const DOM_FREE_PRIMITIVES = [
  {
    file: join(packagesDir, "core/src/primitives/virtual-list.ts"),
    bannedImports: ["@bevelo/motion", "@bevelo/virtual"],
    allowedImports: ["@bevelo/virtual/core"],
  },
  {
    file: join(packagesDir, "core/src/primitives/slider.ts"),
    bannedImports: ["@bevelo/motion", "@bevelo/virtual", "@bevelo/dnd", "@bevelo/runtime"],
  },
  {
    file: join(packagesDir, "core/src/primitives/dialog.ts"),
    bannedImports: [
      "@bevelo/motion",
      "@bevelo/virtual",
      "@bevelo/dnd",
      "@bevelo/runtime",
      "../platform",
    ],
  },
  {
    file: join(packagesDir, "core/src/primitives/sortable-board-layout.ts"),
    bannedImports: ["@bevelo/motion", "@bevelo/virtual", "@bevelo/dnd", "@bevelo/runtime"],
    allowedImports: [
      "@bevelo/dnd/geometry",
      "@bevelo/dnd/multi-container",
      "@bevelo/dnd/state",
      "@bevelo/dnd/tree",
      "@bevelo/runtime/geometry",
    ],
  },
  {
    file: join(packagesDir, "core/src/primitives/sortable-board-strict.ts"),
    bannedImports: ["@bevelo/motion", "@bevelo/virtual", "@bevelo/dnd", "@bevelo/runtime"],
    allowedImports: [
      "@bevelo/dnd/geometry",
      "@bevelo/dnd/modifiers",
      "@bevelo/dnd/multi-container",
      "@bevelo/dnd/sensors",
      "@bevelo/dnd/session",
      "@bevelo/dnd/sortable",
      "@bevelo/dnd/state",
      "@bevelo/dnd/tree",
      "@bevelo/runtime/geometry",
    ],
  },
  {
    file: join(packagesDir, "core/src/primitives/sortable-strict.ts"),
    bannedImports: ["@bevelo/motion", "@bevelo/virtual", "@bevelo/dnd", "@bevelo/runtime"],
    // The strict slice may use dnd's pure reducers and geometry. The package root
    // also exports its DOM half, so only the named pure subpaths are allowed.
    allowedImports: [
      "@bevelo/dnd/collision",
      "@bevelo/dnd/geometry",
      "@bevelo/dnd/modifiers",
      "@bevelo/dnd/sensors",
      "@bevelo/dnd/session",
      "@bevelo/dnd/sortable",
      "@bevelo/dnd/state",
      "@bevelo/dnd/tree",
      "@bevelo/runtime/geometry",
    ],
  },
];


const DOM_GLOBALS = [
  "document",
  "window",
  "navigator",
  "getComputedStyle",
  "getBoundingClientRect",
  "requestAnimationFrame",
  "matchMedia",
  "ResizeObserver",
  "IntersectionObserver",
  "HTMLElement",
  "SVGElement",
  "localStorage",
  "sessionStorage",
  "IntersectionObserverEntry",
];

/** Every TypeScript file under a directory, recursively. */
function filesIn(dir) {
  if (!existsSync(dir)) return [];
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...filesIn(full));
    else if (entry.name.endsWith(".ts")) found.push(full);
  }
  return found;
}

/**
 * Removes block and line comments. A pure module is allowed to *say* it touches no
 * DOM ("no DOM, no clock"); a rule that forbids writing the word is a rule nobody
 * keeps. Strings are not stripped, so a real reference hidden in a string still
 * fails.
 */
function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/\/\/.*$/gm, "");
}

/** The bare import specifiers a module declares. */
function importsOf(source) {
  const specifiers = [];
  for (const match of source.matchAll(/from\s+["']([^"']+)["']/g)) specifiers.push(match[1]);
  return specifiers;
}

const problems = [];

for (const { pkg, pure, live, pureMay, liveMay } of SPLITS) {
  const pureFiles = filesIn(join(packagesDir, pkg, pure));
  const liveFiles = filesIn(join(packagesDir, pkg, live));
  const hasSplit = pureFiles.length + liveFiles.length > 0;
  if (!hasSplit) continue;

  for (const file of pureFiles) {
    const source = readFileSync(file, "utf8");
    const stripped = stripComments(source);
    for (const global of DOM_GLOBALS) {
      if (new RegExp("\\b" + global + "\\b").test(stripped)) {
        problems.push(
          relative(root, file) + ": pure code references " + global + " (it belongs in " + pkg + "/" + live + ")",
        );
      }
    }
    for (const specifier of importsOf(source)) {
      if (/\/live(\/|$)/.test(specifier)) {
        problems.push(relative(root, file) + ": pure code imports live code (" + specifier + ")");
      }
      if (!specifier.startsWith(".") && !pureMay.includes(specifier)) {
        problems.push(relative(root, file) + ": pure code imports a package (" + specifier + ")");
      }
    }
  }

  for (const file of liveFiles) {
    for (const specifier of importsOf(readFileSync(file, "utf8"))) {
      if (!specifier.startsWith(".") && !withinPackages(specifier, liveMay)) {
        problems.push(
          relative(root, file) +
            ": live code imports " +
            specifier +
            ", which is not one of " +
            (liveMay.length > 0 ? liveMay.join(", ") : "anything (the pure package only)"),
        );
      }
    }
  }
}

for (const { file, bannedImports, allowedImports = [] } of DOM_FREE_PRIMITIVES) {
  const source = readFileSync(file, "utf8");
  const stripped = stripComments(source);
  for (const global of DOM_GLOBALS) {
    if (new RegExp("\\b" + global + "\\b").test(stripped)) {
      problems.push(relative(root, file) + ": DOM-free primitive references " + global);
    }
  }
  for (const specifier of importsOf(source)) {
    if (allowedImports.includes(specifier)) continue;
    if (bannedImports.some((banned) => specifier === banned || specifier.startsWith(banned + "/"))) {
      problems.push(relative(root, file) + ": DOM-free primitive imports live binding package " + specifier);
    }
  }
}


/**
 * Pure logic modules (`primitives/*-logic.ts`) remain DOM-free and isolated
 * from DOM binding packages so `SlotDefinition.bind` can evolve inside primitive
 * shells without leaking browser globals into pure state math.
 */
for (const file of filesIn(join(packagesDir, "core/src/primitives"))) {
  if (!file.endsWith("-logic.ts")) continue;
  const source = readFileSync(file, "utf8");
  const stripped = stripComments(source);
  for (const global of DOM_GLOBALS) {
    if (new RegExp("\\b" + global + "\\b").test(stripped)) {
      problems.push(relative(root, file) + ": pure primitive logic references " + global);
    }
  }
  for (const specifier of importsOf(source)) {
    if (
      specifier === "@bevelo/dom" ||
      specifier.startsWith("@bevelo/dom/") ||
      specifier.startsWith("../bindings/")
    ) {
      problems.push(relative(root, file) + ": pure primitive logic imports DOM binding " + specifier);
    }
  }
}

for (const pkg of FOUNDATIONS) {
  const manifestPath = join(packagesDir, pkg, "package.json");
  if (!existsSync(manifestPath)) continue;
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const deps = Object.keys({
    ...manifest.dependencies,
    ...manifest.peerDependencies,
    ...manifest.devDependencies,
  }).filter((name) => name.startsWith("@bevelo/"));
  if (deps.length > 0) {
    problems.push(pkg + " is a foundation but depends on " + deps.join(", "));
  }
}

if (problems.length > 0) {
  console.error("Purity:");
  for (const problem of problems) console.error("  - " + problem);
  process.exit(1);
}
console.log("purity: pure modules, *-logic.ts helpers, and DOM-free primitives touch no DOM");
