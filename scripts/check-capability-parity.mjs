#!/usr/bin/env node
// The capability-parity gate: what @bevelo/react offers beyond a primitive's
// schema, every other adapter offers too, and proves it in a test.
//
// Every adapter accepts every option the core schema declares (the
// schema-coverage tests enforce that). The React wrappers add more on top: a
// checkable tree, async children, option groups, compound parts, an imperative
// controller. This gate reads each React component's props type and its
// exported parts with the TypeScript checker, takes away what the core
// primitive's options already declare, and requires every name left over to be
// accounted for in `scripts/capability-parity/<component>.json`:
//
//   {
//     "capabilities": {
//       "checked": {
//         "react": ["checked", "defaultChecked", "onCheckedChange", "TreeItemCheckbox"],
//         "vue": true, "svelte": true, "solid": true, "web": true
//       }
//     },
//     "reactOnly": { "render": "replaces the root element; the other adapters use slots" }
//   }
//
// A capability an adapter covers (`true`) must be named by at least one test in
// that adapter's test directory, as the literal tag `capability(<component>.<id>)`
// in a test title. A string instead of `true` waives the adapter, and the string
// is the reason. A React name in neither `capabilities[*].react` nor
// `reactOnly` fails the gate, so a prop added to a React wrapper has to be
// classified before it ships.
//
// Run as part of `pnpm verify`: `pnpm check:capabilities`. `--only tree,select`
// checks those components alone.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const reactSrc = join(root, "packages/react/src");
const coreSrc = join(root, "packages/core/src/primitives");
const manifestDir = join(root, "scripts/capability-parity");
const ADAPTERS = ["vue", "svelte", "solid", "web"];

/** Props every React wrapper carries for React's own sake, never a capability. */
const REACT_ERGONOMICS = new Set(["className", "style", "render", "ref", "children", "key"]);

/** React wrappers whose file name differs from the core primitive's. */
const WRAPPER_ALIASES = new Map([
  ["sortable-strict", "sortable-root"],
  ["sortable-board-strict", "sortable-board"],
]);

const onlyArg = process.argv.indexOf("--only");
const only = onlyArg === -1 ? undefined : new Set(process.argv[onlyArg + 1]?.split(",") ?? []);

function pascal(name) {
  return name
    .split("-")
    .map((piece) => piece.charAt(0).toUpperCase() + piece.slice(1))
    .join("");
}

/** Core primitives that have a React wrapper: [component, primitive file, wrapper file]. */
function components() {
  const out = [];
  for (const file of readdirSync(coreSrc).sort()) {
    if (!file.endsWith(".ts")) continue;
    const source = readFileSync(join(coreSrc, file), "utf8");
    if (!/export const [a-z][A-Za-z0-9]*Primitive\s*=\s*(?:\/\*\s*@__PURE__\s*\*\/\s*)?definePrimitive/u.test(source)) continue;
    const name = file.slice(0, -3);
    const wrapper = WRAPPER_ALIASES.get(name) ?? name;
    const wrapperFile = join(reactSrc, wrapper + ".tsx");
    if (!existsSync(wrapperFile)) continue;
    if (only !== undefined && !only.has(wrapper)) continue;
    out.push({ name: wrapper, primitive: join(coreSrc, file), primitiveName: pascal(name), wrapper: wrapperFile });
  }
  return out;
}

const list = components();
const config = ts.parseJsonConfigFileContent(
  JSON.parse(readFileSync(join(root, "tsconfig.base.json"), "utf8")),
  ts.sys,
  join(root, "packages/react"),
);
const program = ts.createProgram(
  list.flatMap((entry) => [entry.wrapper, entry.primitive]),
  { ...config.options, noEmit: true },
);
const checker = program.getTypeChecker();

function moduleExports(file) {
  const source = program.getSourceFile(file);
  const symbol = source === undefined ? undefined : checker.getSymbolAtLocation(source);
  return symbol === undefined ? [] : checker.getExportsOfModule(symbol);
}

function resolved(symbol) {
  return symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
}

/** The property names of an exported type, or undefined when the module has no such type. */
function propertyNames(file, typeName) {
  const symbol = moduleExports(file).find((entry) => entry.name === typeName);
  if (symbol === undefined) return undefined;
  const type = checker.getDeclaredTypeOfSymbol(resolved(symbol));
  return checker.getPropertiesOfType(type).map((property) => property.name);
}

/** The React names beyond the core schema: extra props, then exported components other than the root. */
function reactExtras(entry) {
  const component = pascal(entry.name);
  const coreOptions = new Set(propertyNames(entry.primitive, `Primitive${entry.primitiveName}Options`) ?? []);
  const props = (propertyNames(entry.wrapper, `${component}Props`) ?? []).filter(
    (name) =>
      !coreOptions.has(name) &&
      !REACT_ERGONOMICS.has(name) &&
      !name.startsWith("aria-") &&
      !name.startsWith("data-"),
  );
  const parts = moduleExports(entry.wrapper)
    .filter((symbol) => resolved(symbol).flags & (ts.SymbolFlags.Function | ts.SymbolFlags.Variable))
    .map((symbol) => symbol.name)
    .filter((name) => /^[A-Z]/u.test(name) && name !== component);
  return [...props, ...parts];
}

const testCorpus = new Map();
function adapterTests(adapter) {
  let corpus = testCorpus.get(adapter);
  if (corpus !== undefined) return corpus;
  const parts = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.(ts|tsx|svelte|vue)$/u.test(entry.name)) parts.push(readFileSync(path, "utf8"));
    }
  };
  walk(join(root, "packages", adapter, "test"));
  corpus = parts.join("\n");
  testCorpus.set(adapter, corpus);
  return corpus;
}

const failures = [];
let checked = 0;
for (const entry of list) {
  const extras = reactExtras(entry);
  const manifestPath = join(manifestDir, entry.name + ".json");
  if (!existsSync(manifestPath)) {
    if (extras.length > 0) {
      failures.push(`${entry.name}: React adds ${extras.join(", ")} and scripts/capability-parity/${entry.name}.json does not exist`);
    }
    continue;
  }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const capabilities = manifest.capabilities ?? {};
  const reactOnly = manifest.reactOnly ?? {};
  const classified = new Set(Object.keys(reactOnly));
  for (const [id, capability] of Object.entries(capabilities)) {
    for (const name of capability.react ?? []) classified.add(name);
    for (const adapter of ADAPTERS) {
      const coverage = capability[adapter];
      if (typeof coverage === "string" && coverage.trim().length > 0) continue;
      if (coverage !== true) {
        failures.push(`${entry.name}.${id}: "${adapter}" must be true or a waiver reason`);
        continue;
      }
      const tag = `capability(${entry.name}.${id})`;
      if (!adapterTests(adapter).includes(tag)) {
        failures.push(`${entry.name}.${id}: no test in packages/${adapter}/test names ${tag}`);
      }
    }
    checked += 1;
  }
  for (const name of extras) {
    if (!classified.has(name)) {
      failures.push(`${entry.name}: React's ${name} is in no capability's "react" list and not in "reactOnly"`);
    }
  }
  for (const [name, reason] of Object.entries(reactOnly)) {
    if (typeof reason !== "string" || reason.trim().length === 0) {
      failures.push(`${entry.name}: reactOnly.${name} needs a reason`);
    }
  }
}

if (failures.length > 0) {
  console.error(`capability parity: ${failures.length} problem(s)\n`);
  for (const failure of failures) console.error(`  ${failure}`);
  process.exit(1);
}
console.log(`capability parity: ${list.length} components, ${checked} capabilities covered across ${ADAPTERS.join(", ")}`);
