#!/usr/bin/env node
// Generates the fixture modules the harness mounts, one directory per component:
//
//   src/fixtures/<component>/react.tsx | vue.ts | solid.tsx | svelte.ts | web.ts
//   src/fixtures/<component>/styles.css
//
// A fixture is not a copy of an example: it is the example, imported from the
// tree that already publishes it (examples/components/<name>/<framework>/<variant>),
// plus the two functions the harness calls - mount() and hydrate() - and the
// metadata the index lists. That is why this is generated: 62 components x 4
// frameworks is a mapping, and a hand-written mapping drifts the first time a
// framework's example is added.
//
// A fixture mounts one variant per framework, so a framework directory may carry
// several (input and slider have every variant): the pick is "basic" when the
// directory has it, else the first variant — the same rule reactVariant applies to
// React's own fallback. The React fixture takes the variant the other frameworks
// picked.
//
// It is idempotent: a file is written only when its content differs, and files it
// wrote for a component or framework that is gone are removed. --check reports
// staleness instead of writing (the run-twice test in the repo's verify script).

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(here, "..");
const repoRoot = resolve(appRoot, "..", "..");
const fixturesRoot = join(appRoot, "src", "fixtures");
const componentsRoot = join(repoRoot, "examples", "components");

/** Fixtures imported from the sibling playground; they are not generated from examples. */
function portedFixtures() {
  const file = join(fixturesRoot, "ported.ts");
  if (!existsSync(file)) {
    return new Set();
  }
  return new Set([...readFileSync(file, "utf8").matchAll(/"([^"]+)"/g)].map((match) => match[1]));
}

const PORTED = portedFixtures();

const check = process.argv.includes("--check");
const FRAMEWORKS = ["react", "vue", "solid", "svelte", "web"];
/** The frameworks besides React, the anchor every fixture has. */
const OTHERS = FRAMEWORKS.filter((framework) => framework !== "react");

/** One framework's source file: its extension is what the framework compiles. */
const EXTENSIONS = { react: [".tsx"], vue: [".vue"], solid: [".tsx"], svelte: [".svelte"], web: [".ts"] };
/** A framework entry's module extension, as the harness globs it. */
const MODULE = { react: "tsx", vue: "ts", solid: "tsx", svelte: "ts", web: "ts" };

// The variant a fixture mounts when a framework has no "basic": sortable names its
// list by axis, and "vertical" is the plain draggable one - "disabled" sorting
// first alphabetically would demo a list that cannot be dragged.
const FIXTURE_VARIANT = { sortable: "vertical" };

/** "on-click" -> "On click", the label the index shows. */
function titleOf(variant) {
  const words = variant.split("-");
  return words[0][0].toUpperCase() + words[0].slice(1) + words.slice(1).map((word) => " " + word).join("");
}

/** The variant files of one component's framework directory, by variant name. */
function variantsOf(component, framework) {
  const dir = join(componentsRoot, component, framework);
  if (!existsSync(dir)) {
    return [];
  }
  return readdirSync(dir)
    .filter((file) => EXTENSIONS[framework].some((extension) => file.endsWith(extension)))
    .map((file) => ({ variant: file.slice(0, file.lastIndexOf(".")), file }))
    .sort((a, b) => a.variant.localeCompare(b.variant));
}

/** The components with a React tree: what the harness can show at all. */
function components() {
  return readdirSync(componentsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    // A component can ship framework examples the harness does not mount — sheet is
    // web-components-only — and a fixture needs the React variant to anchor on.
    .filter((entry) => existsSync(join(componentsRoot, entry.name, "react")))
    .map((entry) => entry.name)
    .sort();
}

/** The React variant one component's fixtures use, and why. */
function reactVariant(component, picked) {
  const variants = variantsOf(component, "react").map((entry) => entry.variant);
  if (variants.length === 0) {
    throw new Error(`examples/components/${component}/react has no variants.`);
  }
  const preferred = FIXTURE_VARIANT[component];
  if (preferred !== undefined && variants.includes(preferred)) {
    return { variant: preferred, why: "the component's fixture variant" };
  }
  // The main fixture is the documented default, even when another framework's
  // first variant is an edge case with no React basic counterpart.
  if (variants.includes("basic")) {
    return { variant: "basic", why: "the basic variant the docs open first" };
  }
  if (picked !== undefined) {
    if (!variants.includes(picked)) {
      throw new Error(
        `examples/components/${component}/react has no "${picked}" variant, which is the variant the other frameworks show. Variants: ${variants.join(", ")}`,
      );
    }
    return { variant: picked, why: "the variant the other frameworks show" };
  }
  return { variant: variants[0], why: "the first variant: there is no basic one" };
}

/**
 * A relative import from src/fixtures/<component>/ to the example file.
 *
 * A `.vue` or `.svelte` import keeps its extension: those are not in Vite's
 * resolve.extensions, so "basic" would not find "basic.vue". A `.tsx` import drops
 * it: Vite finds it either way, and a ".tsx" specifier is a TypeScript error
 * without allowImportingTsExtensions.
 */
function importPath(component, framework, file) {
  const from = join(fixturesRoot, component);
  const to = join(componentsRoot, component, framework, file);
  const keepsExtension = framework === "vue" || framework === "svelte";
  const path = (keepsExtension ? relative(from, to) : relative(from, to).replace(/\.[a-z]+$/, ""))
    .split("\\")
    .join("/");
  return path.startsWith(".") ? path : "./" + path;
}

/** The example's path as a reader of this repo writes it, for the metadata. */
function sourcePath(component, framework, file) {
  return `examples/components/${component}/${framework}/${file}`;
}

const HEADER = (component, framework, source) => `// Generated by scripts/generate-fixtures.mjs - edit the script, or the example it
// names, not this file.
//
// ${component} in ${framework}, from ${source}. The harness mounts it at
// /?fixture=${component}&framework=${framework}: ${
  framework === "web"
    ? "mount() for the client render; the custom\n// elements have no server renderer, so there is no hydrate()."
    : "mount() for the client render,\n// hydrate() for the same example over server-rendered markup (?ssr)."
}
`;

function metadata(component, framework, variant) {
  return `export const example: FixtureExample = {
  component: "${component}",
  framework: "${framework}",
  variant: "${variant}",
  title: "${titleOf(variant)}",
  source: "${sourcePath(component, framework, variant + EXTENSIONS[framework][0])}",
};`;
}

function reactFixture(component, variant) {
  const source = importPath(component, "react", variant + ".tsx");
  return `${HEADER(component, "react", sourcePath(component, "react", variant + ".tsx"))}
import "./styles.css";

import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";

import { Example } from "${source}";
import type { FixtureExample } from "../types";

${metadata(component, "react", variant)}

/** The component itself, for the server renderer (src/ssr/react.ts). */
export { Example };

function tree() {
  return (
    <StrictMode>
      <Example />
    </StrictMode>
  );
}

/** Mount the example: one React root over the harness's stage. */
export function mount(root: HTMLElement): void {
  createRoot(root).render(tree());
}

/** Hydrate server-rendered markup (?ssr) instead of mounting over empty DOM. */
export function hydrate(root: HTMLElement): void {
  hydrateRoot(root, tree());
}
`;
}

function vueFixture(component, variant) {
  const source = importPath(component, "vue", variant + ".vue");
  return `${HEADER(component, "vue", sourcePath(component, "vue", variant + ".vue"))}
import "./styles.css";

import { createApp, createSSRApp } from "vue";

import Component from "${source}";
import type { FixtureExample } from "../types";

${metadata(component, "vue", variant)}

/** The component itself, for the server renderer (src/ssr/vue.ts). */
export { Component };

/** Mount the example: one Vue app over the harness's stage. */
export function mount(root: HTMLElement): void {
  createApp(Component).mount(root);
}

/** Hydrate server-rendered markup (?ssr) instead of mounting over empty DOM. */
export function hydrate(root: HTMLElement): void {
  createSSRApp(Component).mount(root);
}
`;
}

function svelteFixture(component, variant) {
  const source = importPath(component, "svelte", variant + ".svelte");
  return `${HEADER(component, "svelte", sourcePath(component, "svelte", variant + ".svelte"))}
import "./styles.css";

import { hydrate as hydrateSvelte, mount as mountSvelte } from "svelte";

import Component from "${source}";
import type { FixtureExample } from "../types";

${metadata(component, "svelte", variant)}

/** The component itself, for the server renderer (src/ssr/svelte.ts). */
export { Component };

/** Mount the example: one Svelte component root over the harness's stage. */
export function mount(root: HTMLElement): void {
  mountSvelte(Component, { target: root });
}

/** Hydrate server-rendered markup (?ssr) instead of mounting over empty DOM. */
export function hydrate(root: HTMLElement): void {
  hydrateSvelte(Component, { target: root });
}
`;
}

function solidFixture(component, variant) {
  const source = importPath(component, "solid", variant + ".tsx");
  return `${HEADER(component, "solid", sourcePath(component, "solid", variant + ".tsx"))}
import "./styles.css";

import { hydrate as hydrateSolid, render } from "solid-js/web";

import { Example } from "${source}";
import type { FixtureExample } from "../types";

${metadata(component, "solid", variant)}

/** The component itself; Solid has no server renderer here (see src/ssr/). */
export { Example };

/** Mount the example: one Solid root over the harness's stage. */
export function mount(root: HTMLElement): void {
  render(() => <Example />, root);
}

/** Hydrate server-rendered markup (?ssr) instead of mounting over empty DOM. */
export function hydrate(root: HTMLElement): void {
  hydrateSolid(() => <Example />, root);
}
`;
}

function webFixture(component, variant) {
  const source = importPath(component, "web", variant + ".ts");
  return `${HEADER(component, "web", sourcePath(component, "web", variant + ".ts"))}
import "./styles.css";

import { mount as mountExample } from "${source}";
import type { FixtureExample } from "../types";

${metadata(component, "web", variant)}

/** Mount the example: the custom elements its own mount() places in the stage. */
export function mount(root: HTMLElement): void {
  mountExample(root);
}
`;
}

/**
 * The fixture directory's stylesheet. The look of an example is not the
 * fixture's to define: it comes from @bevelo/examples/styles, which src/main.ts
 * imports once for the whole app. This file is the hook for a rule that only a
 * fixture needs (a stage size, a scroll box), and stays empty until one does.
 */
function stylesFixture(component) {
  return `/* ${component}: the fixture's own styles.

   The example's look is @bevelo/examples/styles - tokens, base and the
   per-component rules - imported once by src/main.ts, not here: a rule in this
   file is one the component's fixtures need and its example does not (a stage
   size, a scroll wrapper), and the fixtures have none today. The four fixture
   modules of a component import this file, so a rule added here is scoped to
   that component's pages. */
`;
}

const created = [];
const removed = [];
const stale = [];

function emit(path, content) {
  const current = existsSync(path) ? readFileSync(path, "utf8") : undefined;
  if (current === content) {
    return;
  }
  if (check) {
    stale.push(relative(repoRoot, path));
    return;
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  created.push(relative(repoRoot, path));
}

function prune(component, keep) {
  const dir = join(fixturesRoot, component);
  if (!existsSync(dir)) {
    return;
  }
  for (const file of readdirSync(dir)) {
    if (keep.includes(file)) {
      continue;
    }
    if (check) {
      stale.push(relative(repoRoot, join(dir, file)));
      continue;
    }
    rmSync(join(dir, file), { force: true });
    removed.push(relative(repoRoot, join(dir, file)));
  }
}

const names = components();
for (const component of names) {
  const picks = {};
  for (const framework of OTHERS) {
    const variants = variantsOf(component, framework);
    if (variants.length === 0) {
      continue;
    }
    const basic = variants.find((entry) => entry.variant === "basic");
    const preferred = variants.find((entry) => entry.variant === FIXTURE_VARIANT[component]);
    picks[framework] = (preferred ?? basic ?? variants[0]).variant;
  }

  const keep = ["styles.css"];
  emit(join(fixturesRoot, component, "styles.css"), stylesFixture(component));

  const react = reactVariant(component, picks.vue ?? picks.solid ?? picks.svelte);
  emit(join(fixturesRoot, component, "react.tsx"), reactFixture(component, react.variant));
  keep.push("react.tsx");

  for (const framework of OTHERS) {
    const variant = picks[framework];
    if (variant === undefined) {
      continue;
    }
    const build = { vue: vueFixture, svelte: svelteFixture, solid: solidFixture, web: webFixture }[framework];
    const file = `${framework}.${MODULE[framework]}`;
    emit(join(fixturesRoot, component, file), build(component, variant));
    keep.push(file);
  }

  prune(component, keep);
}

// A directory for a component the example tree no longer has is stale, too.
if (existsSync(fixturesRoot)) {
  for (const entry of readdirSync(fixturesRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || names.includes(entry.name) || PORTED.has(entry.name)) {
      continue;
    }
    const path = join(fixturesRoot, entry.name);
    if (check) {
      stale.push(relative(repoRoot, path));
      continue;
    }
    rmSync(path, { recursive: true, force: true });
    removed.push(relative(repoRoot, path));
  }
}

const counts = {};
for (const framework of FRAMEWORKS) {
  counts[framework] = names.filter((component) =>
    existsSync(join(fixturesRoot, component, `${framework}.${MODULE[framework]}`)),
  ).length;
}

if (check) {
  if (stale.length > 0) {
    console.log(`fixtures: ${stale.length} generated file(s) are stale`);
    for (const path of stale) {
      console.log("  " + path);
    }
    process.exitCode = 1;
  } else {
    console.log(`fixtures: ${names.length} components, up to date`);
  }
} else {
  console.log(
    `fixtures: ${names.length} components - ` +
      FRAMEWORKS.map((framework) => `${counts[framework]} ${framework}`).join(", "),
  );
  console.log(`fixtures: ${created.length} written, ${removed.length} removed`);
}
