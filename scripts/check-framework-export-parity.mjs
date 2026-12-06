#!/usr/bin/env node
// Every component both React and Solid expose as a subpath must exist in Vue,
// Svelte and the custom elements of @bevelo/web, and be reachable there:
// through the package subpath and through the root entry (for web, the
// elements aggregate).

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { extractExportPath } from "./lib/package-exports.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const allowlist = JSON.parse(
  readFileSync(join(root, "scripts", "framework-parity-allowlist.json"), "utf8"),
);

const INTERNAL = new Set([
  "headless",
]);

function manifestExports(packageName) {
  const manifest = JSON.parse(readFileSync(join(root, "packages", packageName, "package.json"), "utf8"));
  return new Set(
    Object.keys(manifest.exports ?? {})
      .filter((key) => key.startsWith("./"))
      .map((key) => key.slice(2)),
  );
}

function componentFile(packageName, name, extension) {
  return join(root, "packages", packageName, "src", name + extension);
}

/**
 * Where each checked adapter keeps a component: the first existing file, the
 * package subpath that reaches it, and the module the root entry re-exports it
 * through.
 */
const ADAPTERS = [
  {
    packageName: "vue",
    locations: (name) => [{ file: componentFile("vue", name, ".ts"), subpath: name, entry: "index.ts" }],
  },
  {
    packageName: "svelte",
    locations: (name) => [
      { file: componentFile("svelte", name, ".svelte"), subpath: name, entry: "index.ts" },
      { file: componentFile("svelte", name, ".ts"), subpath: name, entry: "index.ts" },
    ],
  },
  {
    packageName: "web",
    locations: (name) => [
      { file: componentFile("web", "elements/" + name, ".ts"), subpath: "elements/" + name, entry: "elements.ts" },
      { file: componentFile("web", name, ".ts"), subpath: name, entry: "index.ts" },
    ],
  },
];

/** Whether an entry module names `./<subpath>` as a whole path, not as a prefix of a longer one. */
function reExports(source, subpath) {
  const escaped = subpath.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
  return new RegExp("\\./" + escaped + "(?![\\w-])").test(source);
}

const reactExports = manifestExports("react");
const solidExports = manifestExports("solid");
const reference = [...reactExports]
  .filter((name) => solidExports.has(name))
  .filter((name) => !name.endsWith("-parts") && !name.endsWith("-strict") && !INTERNAL.has(name))
  .filter((name) =>
    existsSync(componentFile("react", name, ".tsx")) &&
    existsSync(componentFile("solid", name, ".tsx")))
  .sort();

const problems = [];
const allowlistedGaps = [];
for (const { packageName, locations } of ADAPTERS) {
  const exports = manifestExports(packageName);
  const allowedMissing = new Set(allowlist[packageName] ?? []);
  for (const name of allowedMissing) {
    if (!reference.includes(name)) {
      problems.push(`${packageName}: ${name} is in framework-parity-allowlist.json but not in reference surface; remove it`);
    }
  }
  for (const name of reference) {
    const found = locations(name).find((location) => existsSync(location.file));
    if (found === undefined) {
      if (allowedMissing.has(name)) {
        allowlistedGaps.push(`${packageName}/${name}`);
      } else {
        problems.push(`${packageName}: missing ${name} (present in React + Solid; implement it or explicitly allowlist in scripts/framework-parity-allowlist.json)`);
      }
      continue;
    }
    if (allowedMissing.has(name)) {
      problems.push(`${packageName}: ${name} now exists; remove it from scripts/framework-parity-allowlist.json`);
    }
    if (!exports.has(found.subpath)) {
      problems.push(`${packageName}: ${name} has an implementation but no ./${found.subpath} package export`);
    }
    const entry = readFileSync(join(root, "packages", packageName, "src", found.entry), "utf8");
    if (!reExports(entry, found.subpath)) {
      problems.push(`${packageName}: ${name} has an implementation but no root entry export`);
    }
  }
}

// Engine subpaths: every adapter exposes ./dnd, ./virtual and ./presence with the same
// runtime names per family, and re-exports them from its root. Web is exempt: it has no
// hooks. Names follow each framework's convention for one role:
//   React, Vue and Svelte use the hook form, `use` + role (useDropZone).
//   Solid uses `create` + role (createDropZone), with four deliberate exceptions where
//   `create<Role>` would shadow the engine's own factory or misname what it returns:
//   createDragDrop (createDnd is @bevelo/dnd/dom's), createVirtualItems (it returns the
//   rendered items, not a virtualizer), createPresenceSignal and createPresenceGroupSignal
//   (they return signals, not the presence engine).
// An adapter may export nothing else at runtime from these modules (types are free), so a
// convenience re-export in one adapter is a gap in the other three.
const ENGINE_SUBPATHS = ["dnd", "virtual", "presence"];
const ENGINE_ROLES = {
  dnd: ["Dnd", "DropZone", "DragItem", "DragOverlay", "DragState"],
  virtual: ["Virtualizer"],
  presence: ["Presence", "PresenceGroup"],
};
const SOLID_NAMES = {
  Dnd: "createDragDrop",
  Virtualizer: "createVirtualItems",
  Presence: "createPresenceSignal",
  PresenceGroup: "createPresenceGroupSignal",
};
const ENGINE_ADAPTERS = {
  react: { file: (subpath) => subpath + ".ts", name: (role) => "use" + role },
  vue: { file: (subpath) => subpath + ".ts", name: (role) => "use" + role },
  svelte: { file: (subpath) => subpath + ".svelte.ts", name: (role) => "use" + role },
  solid: { file: (subpath) => subpath + ".ts", name: (role) => SOLID_NAMES[role] ?? "create" + role },
};

/** The runtime names a module exports: functions, consts, classes and value re-exports. */
function valueExports(source) {
  const names = new Set();
  for (const match of source.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)) {
    names.add(match[1]);
  }
  for (const match of source.matchAll(/^export\s*\{([^}]*)\}/gm)) {
    for (const part of match[1].split(",")) {
      const name = part.trim().split(/\s+as\s+/).pop()?.replace(/^type\s+/, "");
      if (name && !part.trim().startsWith("type ")) names.add(name);
    }
  }
  return names;
}

/** The runtime names a root entry re-exports from `./<module>`. */
function rootReExports(source, module) {
  const names = new Set();
  const escaped = module.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
  for (const match of source.matchAll(new RegExp("^export\\s*\\{([^}]*)\\}\\s*from\\s*\"\\./" + escaped + "(?:\\.js)?\"", "gm"))) {
    for (const part of match[1].split(",")) {
      const name = part.trim();
      if (name && !name.startsWith("type ")) names.add(name.split(/\s+as\s+/).pop());
    }
  }
  return names;
}

let engineChecks = 0;
for (const [adapter, convention] of Object.entries(ENGINE_ADAPTERS)) {
  const manifest = JSON.parse(readFileSync(join(root, "packages", adapter, "package.json"), "utf8"));
  const entry = readFileSync(join(root, "packages", adapter, "src", "index.ts"), "utf8");
  for (const subpath of ENGINE_SUBPATHS) {
    engineChecks += 1;
    const file = convention.file(subpath);
    const path = join(root, "packages", adapter, "src", file);
    const exportEntry = manifest.exports?.["./" + subpath];
    if (exportEntry === undefined) problems.push(`${adapter}: no ./${subpath} package export`);
    else if (extractExportPath(exportEntry) === undefined) problems.push(`${adapter}: invalid ./${subpath} package export`);
    if (!existsSync(path)) {
      problems.push(`${adapter}: ./${subpath} has no src/${file}`);
      continue;
    }
    const expected = ENGINE_ROLES[subpath].map(convention.name);
    const actual = valueExports(readFileSync(path, "utf8"));
    const rooted = rootReExports(entry, file.replace(/\.ts$/, ""));
    for (const name of expected) {
      if (!actual.has(name)) problems.push(`${adapter}: ./${subpath} does not export ${name}`);
      if (!rooted.has(name)) problems.push(`${adapter}: the root entry does not re-export ${name} from ./${subpath}`);
    }
    for (const name of actual) {
      if (!expected.includes(name)) {
        problems.push(`${adapter}: ./${subpath} exports ${name}, which is not a ${subpath} role (${expected.join(", ")}); add the role to every adapter or drop the export`);
      }
    }
  }
}

if (problems.length > 0) {
  console.error("framework export parity:");
  for (const problem of problems) console.error("  - " + problem);
  process.exit(1);
}

console.log(
  `framework export parity: ${reference.length} reference component surfaces checked (${allowlistedGaps.length} allowlisted missing across vue/svelte/web); ${engineChecks} engine subpaths agree across react/vue/solid/svelte`,
);
