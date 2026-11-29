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

/** Packages with a pure/live split, and the module each half may not reach for. */
const SPLITS = [
  { pkg: "motion", pure: "src/pure", live: "src/live", liveMay: ["@ui-kit/runtime"] },
  { pkg: "dnd", pure: "src/pure", live: "src/live", liveMay: ["@ui-kit/runtime", "@ui-kit/motion"] },
];

/** Packages that must import no other package at all. */
const FOUNDATIONS = ["runtime", "date", "icons", "styles"];

/**
 * Primitives already migrated to the DOM-free boundary. Once a file is listed
 * here it may not regain an element type, a DOM global, or the live binding
 * packages. Add a primitive here only after its adapter owns those facts and
 * effects.
 */
const DOM_FREE_PRIMITIVES = [
  {
    file: join(packagesDir, "core/src/primitives/virtual-list.ts"),
    bannedImports: ["@ui-kit/motion", "@ui-kit/virtual"],
  },
  {
    file: join(packagesDir, "core/src/primitives/slider.ts"),
    bannedImports: ["@ui-kit/motion", "@ui-kit/virtual", "@ui-kit/dnd", "@ui-kit/runtime"],
  },
  {
    file: join(packagesDir, "core/src/primitives/dialog.ts"),
    bannedImports: [
      "@ui-kit/motion",
      "@ui-kit/virtual",
      "@ui-kit/dnd",
      "@ui-kit/runtime",
      "../platform",
    ],
  },
  {
    file: join(packagesDir, "core/src/primitives/sortable-board-layout.ts"),
    bannedImports: ["@ui-kit/motion", "@ui-kit/virtual", "@ui-kit/dnd", "@ui-kit/runtime"],
    allowedImports: ["@ui-kit/dnd/geometry", "@ui-kit/dnd/multi-container"],
  },
  {
    file: join(packagesDir, "core/src/primitives/sortable-board-strict.ts"),
    bannedImports: ["@ui-kit/motion", "@ui-kit/virtual", "@ui-kit/dnd", "@ui-kit/runtime"],
    allowedImports: [
      "@ui-kit/dnd/geometry",
      "@ui-kit/dnd/modifiers",
      "@ui-kit/dnd/multi-container",
      "@ui-kit/dnd/sensors",
      "@ui-kit/dnd/session",
      "@ui-kit/dnd/sortable",
    ],
  },
  {
    file: join(packagesDir, "core/src/primitives/sortable-strict.ts"),
    bannedImports: ["@ui-kit/motion", "@ui-kit/virtual", "@ui-kit/dnd", "@ui-kit/runtime"],
    // The strict slice may use dnd's pure reducers and geometry. The package root
    // also exports its DOM half, so only the named pure subpaths are allowed.
    allowedImports: [
      "@ui-kit/dnd/collision",
      "@ui-kit/dnd/geometry",
      "@ui-kit/dnd/modifiers",
      "@ui-kit/dnd/sensors",
      "@ui-kit/dnd/session",
      "@ui-kit/dnd/sortable",
    ],
  },
];


/**
 * The compatibility renderer is not a general core dependency. With the legacy
 * component runtime retired, the complete render seam is two modules: agent
 * observation (which reads the renderer's descriptions to observe live DOM)
 * and the root barrel's re-exports. Everything else in core must use the pure
 * description types or a strict primitive boundary.
 */
const LEGACY_RENDER_SEAM = new Set([
  join(packagesDir, "core/src/agent.ts"),
  join(packagesDir, "core/src/index.ts"),
]);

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

for (const { pkg, pure, live, liveMay } of SPLITS) {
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
      if (specifier.startsWith("@ui-kit/")) {
        problems.push(relative(root, file) + ": pure code imports a package (" + specifier + ")");
      }
    }
  }

  for (const file of liveFiles) {
    for (const specifier of importsOf(readFileSync(file, "utf8"))) {
      if (!specifier.startsWith(".") && !liveMay.includes(specifier)) {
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


// The legacy renderer stays inside its declared seam. In particular, primitive
// modules may not reach back into defineComponent or render.ts; doing so would
// make the strict boundary depend on the system it replaces.
for (const file of filesIn(join(packagesDir, "core/src"))) {
  if (file.endsWith("/render.ts")) continue;
  const specifiers = importsOf(readFileSync(file, "utf8"));
  for (const specifier of specifiers) {
    const legacyRenderer = specifier === "./render" || specifier === "../render";
    if (legacyRenderer && !LEGACY_RENDER_SEAM.has(file)) {
      problems.push(relative(root, file) + ": imports the legacy renderer outside its compatibility seam");
    }
    if (file.includes("/primitives/") && (specifier === "../component" || specifier === "../render")) {
      problems.push(relative(root, file) + ": primitive imports the legacy component/render system");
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
  }).filter((name) => name.startsWith("@ui-kit/"));
  if (deps.length > 0) {
    problems.push(pkg + " is a foundation but depends on " + deps.join(", "));
  }
}

if (problems.length > 0) {
  console.error("Purity:");
  for (const problem of problems) console.error("  - " + problem);
  process.exit(1);
}
console.log("purity: pure code touches no DOM; legacy render access is confined to its compatibility seam");
