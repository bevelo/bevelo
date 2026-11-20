#!/usr/bin/env node
// Compiles the framework example tree into modules the docs app can mount.
//
// examples/components/<name>/<framework>/<variant>.<ext> are Vue SFCs, Solid TSX
// and Svelte components: none of them are files Next can compile, and the kit's
// adapters ship as .vue/.svelte sources too. So this script compiles each example
// with the framework's own compiler (Vite + @vitejs/plugin-vue, vite-plugin-solid,
// @sveltejs/vite-plugin-svelte) into one self-contained ES module per example
// under src/generated/framework-examples/<framework>/<name>/<variant>.js, and
// writes src/generated/framework-examples.ts: the module map the client component
// in src/components/framework-example.tsx imports with a static dynamic import
// (Next cannot analyse an import path it has never seen, so the map is generated
// rather than computed at runtime).
//
// Every emitted module exports mount(element) -> cleanup: Vue's createApp,
// Solid's render, Svelte's mount. The runtime is bundled in, so the emitted file
// has no bare imports: the docs bundle never has to resolve "vue"/"solid-js"/
// "svelte" or their server/client export conditions, and a framework instance is
// created only when a tab is opened.
//
// Run by "pnpm build" and "pnpm dev" before Next starts; runnable alone with
// "pnpm generate:frameworks". Requires src/generated/registry.json (written by
// generate-content.mjs, which runs first) for the example ids.

import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import vue from "@vitejs/plugin-vue";
import solid from "vite-plugin-solid";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { getHighlighter } from "fumadocs-core/highlight";

// lib/frameworks.ts owns every decision about which file is a component's example
// (the variant fallbacks, the React source extraction, the generated-file banner),
// so this script reads the same functions the pages read instead of re-deciding
// them. It is TypeScript with an extensionless import, which Node runs here
// through the same transpiling hooks generate-content.mjs installs.
import "./ts-hooks.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const appDir = join(here, "..");
const repoRoot = resolve(appDir, "..", "..");
const componentsRoot = join(repoRoot, "examples", "components");
const registryFile = join(appDir, "src", "generated", "registry.json");
const generatedDir = join(appDir, "src", "generated");
const outputDir = join(generatedDir, "framework-examples");
// Vite needs real files for its entries; they are throwaway input, so they live
// under node_modules/.cache rather than in the source tree.
const cacheDir = join(appDir, "node_modules", ".cache", "framework-examples");

const { reactVariantSource, stripBanner } = await import("../src/lib/frameworks.ts");

/**
 * The frameworks whose example files need compiling, and the compiler each one
 * needs. "react" is not here: a React example is rendered by the docs app itself,
 * from @ui-kit/examples, so it is already a component Next can bundle.
 */
const compilers = [
  {
    id: "vue",
    folder: "vue",
    extension: "vue",
    plugins: () => [vue()],
    entry: (component, variant, file) =>
      [
        "// Generated entry: mounts the Vue example with the Vue runtime.",
        'import { createApp } from "vue";',
        'import Example from ' + JSON.stringify(file) + ";",
        "",
        "export const framework = " + JSON.stringify("vue") + ";",
        "export const component = " + JSON.stringify(component) + ";",
        "export const variant = " + JSON.stringify(variant) + ";",
        "",
        "/** Mount the example into element; the returned function unmounts it. */",
        "export function mount(element) {",
        "  const app = createApp(Example);",
        "  app.mount(element);",
        "  return () => app.unmount();",
        "}",
        "",
      ].join("\n"),
  },
  {
    id: "solid",
    folder: "solid",
    extension: "tsx",
    plugins: () => [solid()],
    entry: (component, variant, file) =>
      [
        "// Generated entry: mounts the Solid example with Solid's renderer.",
        'import { createComponent } from "solid-js";',
        'import { render } from "solid-js/web";',
        "import { Example } from " + JSON.stringify(file) + ";",
        "",
        "export const framework = " + JSON.stringify("solid") + ";",
        "export const component = " + JSON.stringify(component) + ";",
        "export const variant = " + JSON.stringify(variant) + ";",
        "",
        "/** Mount the example into element; the returned function unmounts it. */",
        "export function mount(element) {",
        "  return render(() => createComponent(Example, {}), element);",
        "}",
        "",
      ].join("\n"),
  },
  {
    id: "svelte",
    folder: "svelte",
    extension: "svelte",
    plugins: () => [
      svelte({
        // The adapters read host props once on purpose (their whole factory runs
        // once per mount); Svelte's warning about that is a note about the adapter
        // design, not something this build can fix, and it would print 45 times.
        onwarn: (warning, handler) => {
          if (warning.code === "state_referenced_locally") {
            return;
          }
          handler(warning);
        },
      }),
    ],
    entry: (component, variant, file) =>
      [
        "// Generated entry: mounts the Svelte example with Svelte 5's client API.",
        'import { mount as createSvelteComponent, unmount as destroySvelteComponent } from "svelte";',
        "import Example from " + JSON.stringify(file) + ";",
        "",
        "export const framework = " + JSON.stringify("svelte") + ";",
        "export const component = " + JSON.stringify(component) + ";",
        "export const variant = " + JSON.stringify(variant) + ";",
        "",
        "/** Mount the example into element; the returned function unmounts it. */",
        "export function mount(element) {",
        "  const instance = createSvelteComponent(Example, { target: element });",
        "  return () => {",
        "    destroySvelteComponent(instance);",
        "  };",
        "}",
        "",
      ].join("\n"),
  },
  {
    id: "web",
    folder: "web",
    extension: "ts",
    // Web examples need no framework compiler: they are plain TypeScript that
    // imports @ui-kit/web's element definitions and exports mount() itself.
    plugins: () => [],
    entry: (component, variant, file) =>
      [
        "// Generated entry: mounts the web-components example.",
        "import * as example from " + JSON.stringify(file) + ";",
        "",
        "export const framework = " + JSON.stringify("web") + ";",
        "export const component = " + JSON.stringify(component) + ";",
        "export const variant = " + JSON.stringify(variant) + ";",
        "",
        "/** Mount the example into element; the returned function unmounts it. */",
        "export const mount = example.mount;",
        "",
      ].join("\n"),
  },
];

function readRegistry() {
  if (!existsSync(registryFile)) {
    throw new Error(
      "generate-framework-examples: " + relative(repoRoot, registryFile) + " is missing; run generate-content.mjs first.",
    );
  }
  return JSON.parse(readFileSync(registryFile, "utf8"));
}

/** The files one framework ships for one component, as { variant, file }. */
function examplesFor(component, folder, extension) {
  const directory = join(componentsRoot, component, folder);
  if (!existsSync(directory)) {
    return [];
  }
  return readdirSync(directory)
    .filter((name) => name.endsWith("." + extension))
    .sort()
    .map((name) => ({ variant: name.slice(0, -("." + extension).length), file: join(directory, name) }));
}

/** Every example the whole tree has, per framework, in registry order. */
function collect(registry) {
  const found = [];
  for (const doc of registry.components) {
    for (const compiler of compilers) {
      for (const example of examplesFor(doc.name, compiler.folder, compiler.extension)) {
        found.push({ component: doc.name, framework: compiler.id, variant: example.variant, file: example.file });
      }
    }
  }
  return found;
}

/** One Vite build per framework: its plugins are the only ones that see its files. */
async function compileFramework(compiler, examples) {
  const entries = {};
  for (const example of examples) {
    const entryFile = join(cacheDir, compiler.id, example.component, example.variant + ".ts");
    await mkdir(dirname(entryFile), { recursive: true });
    await writeFile(entryFile, compiler.entry(example.component, example.variant, example.file));
    entries[compiler.id + "/" + example.component + "/" + example.variant] = entryFile;
  }
  if (Object.keys(entries).length === 0) {
    return 0;
  }
  await build({
    configFile: false,
    root: appDir,
    logLevel: "warn",
    plugins: compiler.plugins(),
    // The framework runtime is bundled in on purpose (see the file header): the
    // emitted module is then plain browser JavaScript with no import specifiers.
    build: {
      outDir: stagingDir,
      emptyOutDir: false,
      copyPublicDir: false,
      target: "es2022",
      minify: "esbuild",
      reportCompressedSize: false,
      rollupOptions: {
        input: entries,
        // Each entry must keep exporting mount(), even though the shared runtime
        // chunk is where most of the code lands.
        preserveEntrySignatures: "strict",
        output: {
          format: "es",
          entryFileNames: "[name].js",
          chunkFileNames: "chunks/[name]-[hash].js",
          assetFileNames: "assets/[name]-[hash][extname]",
        },
      },
    },
  });
  return Object.keys(entries).length;
}

/** The variant part of an example id, e.g. "basic" for button-basic. */
function variantOf(component, id) {
  return id.startsWith(component + "-") ? id.slice(component.length + 1) : id;
}

/** The shiki language each framework's source is highlighted as. */
const highlightLang = { vue: "vue", solid: "tsx", svelte: "svelte", react: "tsx", web: "typescript" };

const themes = { light: "github-light-default", dark: "github-dark-default" };
const highlighters = new Map();
const highlighted = new Map();

/**
 * One source file as highlighted HTML, computed once per unique (language,
 * code) pair at build time: the client renders the markup, it never runs a
 * highlighter. The inner HTML is what sits inside the panel's <code>; the
 * token spans carry --shiki-light/--shiki-dark variables, which the fumadocs
 * shiki stylesheet resolves for the active theme.
 */
async function highlight(code, lang) {
  const key = lang + "\n" + code;
  let html = highlighted.get(key);
  if (html === undefined) {
    let pending = highlighters.get(lang);
    if (pending === undefined) {
      pending = getHighlighter("js", { langs: [lang], themes: [themes.light, themes.dark] });
      highlighters.set(lang, pending);
    }
    const highlighter = await pending;
    const output = highlighter.codeToHtml(code, { lang, themes, defaultColor: false });
    html = output.slice(output.indexOf("<code>") + "<code>".length, output.lastIndexOf("</code>"));
    highlighted.set(key, html);
  }
  return html;
}

/**
 * The module map. One entry per example file the build produced - every
 * curated variant, not just a component's first - plus React's own source for
 * every variant, so a tab can show the code next to the live component without
 * the client reading the repository.
 */
async function moduleMap(registry, built, examples) {
  const files = new Map();
  for (const example of examples) {
    files.set(example.component + "/" + example.framework + "/" + example.variant, example);
  }
  const reactSources = {};
  const reactSourceHtml = {};
  const pending = [];
  for (const doc of registry.components) {
    for (const example of doc.examples) {
      const variant = variantOf(doc.name, example.id);
      const react = reactVariantSource(doc.name, example.id);
      if (react !== undefined) {
        reactSources[example.id] = react;
        pending.push({ kind: "react", id: example.id, code: react });
      }
      for (const compiler of compilers) {
        const found = files.get(doc.name + "/" + compiler.id + "/" + variant);
        if (found === undefined || !built.has(doc.name + "/" + compiler.id + "/" + variant)) {
          continue;
        }
        pending.push({
          kind: "entry",
          component: doc.name,
          variant,
          framework: compiler.id,
          fileVariant: found.variant,
          code: stripBanner(readFileSync(found.file, "utf8")),
        });
      }
    }
  }
  const html = new Map();
  for (const item of pending) {
    const lang = highlightLang[item.kind === "react" ? "react" : item.framework];
    const key = lang + "\n" + item.code;
    if (!html.has(key)) {
      html.set(key, await highlight(item.code, lang));
    }
    item.codeHtml = html.get(key);
  }
  const entries = pending
    .filter((item) => item.kind === "entry")
    .map((item) => ({
      component: item.component,
      variant: item.variant,
      framework: item.framework,
      code: item.code,
      codeHtml: item.codeHtml,
      load: "./framework-examples/" + item.framework + "/" + item.component + "/" + item.fileVariant + ".js",
    }));
  for (const item of pending) {
    if (item.kind === "react") {
      reactSourceHtml[item.id] = item.codeHtml;
    }
  }
  const lines = [
    "// Generated by scripts/generate-framework-examples.mjs - do not edit.",
    "//",
    "// It is the module map for the live framework tabs in this app: one entry per",
    "// example under examples/components/<name>/<framework>/, compiled by Vite with",
    "// that framework's own compiler. Each load() is a static dynamic import of the",
    "// emitted module, which exports mount(element) -> cleanup; the map exists",
    "// because a runtime-computed import path is invisible to Next's bundler.",
    "",
    'import type { FrameworkId } from "@/lib/framework-meta";',
    "",
    "/** What a compiled example module exports. */",
    "export interface FrameworkExampleModule {",
    "  framework: FrameworkId;",
    "  component: string;",
    "  variant: string;",
    "  /** Mount the example into element; the returned function unmounts it. */",
    "  mount: (element: HTMLElement) => () => void;",
    "}",
    "",
    "/** One framework's example for one variant of one component. */",
    "export interface FrameworkExampleEntry {",
    "  component: string;",
    "  variant: string;",
    "  framework: FrameworkId;",
    "  /** The adapter file, banner removed, for the tab's source panel. */",
    "  code: string;",
    "  /** The same source highlighted by shiki at build time; inner HTML for <code>. */",
    "  codeHtml: string;",
    "  /** Static dynamic import of the compiled module. */",
    "  load: () => Promise<FrameworkExampleModule>;",
    "}",
    "",
    "/** Every example the build compiled, in registry order. */",
    "export const frameworkExamples: FrameworkExampleEntry[] = [",
    ...entries.map(
      (entry) =>
        "  {\n" +
        "    component: " +
        JSON.stringify(entry.component) +
        ",\n" +
        "    variant: " +
        JSON.stringify(entry.variant) +
        ",\n" +
        "    framework: " +
        JSON.stringify(entry.framework) +
        ",\n" +
        "    code: " +
        JSON.stringify(entry.code) +
        ",\n" +
        "    codeHtml: " +
        JSON.stringify(entry.codeHtml) +
        ",\n" +
        "    load: () => import(" +
        JSON.stringify(entry.load) +
        "),\n" +
        "  },",
    ),
    "];",
    "",
    "/** React's own example source, by example id, for every variant. */",
    "export const reactExampleSources: Record<string, string> = {",
    ...Object.entries(reactSources).map(
      ([id, source]) => "  " + JSON.stringify(id) + ": " + JSON.stringify(source) + ",",
    ),
    "};",
    "",
    "/** The same sources highlighted by shiki at build time; inner HTML for <code>. */",
    "export const reactExampleSourceHtml: Record<string, string> = {",
    ...Object.entries(reactSourceHtml).map(
      ([id, html]) => "  " + JSON.stringify(id) + ": " + JSON.stringify(html) + ",",
    ),
    "};",
    "",
  ];
  return lines.join("\n");
}

const registry = readRegistry();
const examples = collect(registry);

// Atomic output. Two builds of this app can overlap (the e2e suite builds while a
// developer runs the app), and deleting the target directory under a running build
// produced ENOTEMPTY and half-written modules. Compile into a sibling temp dir and
// swap it in at the end, so a reader sees either the old tree or the new one.
const stagingDir = outputDir + ".staging";
rmSync(stagingDir, { recursive: true, force: true });
rmSync(cacheDir, { recursive: true, force: true });
mkdirSync(stagingDir, { recursive: true });

const built = new Set();
for (const compiler of compilers) {
  const mine = examples.filter((example) => example.framework === compiler.id);
  if (mine.length === 0) {
    continue;
  }
  const count = await compileFramework(compiler, mine);
  for (const example of mine) {
    built.add(example.component + "/" + example.framework + "/" + example.variant);
  }
  // A declaration beside each compiled module: the modules are minified bundles,
  // and TypeScript should read their public shape (this) instead of inferring it
  // from the bundle.
  await Promise.all(
    mine.map((example) => {
      const declaration = [
        "// Generated by scripts/generate-framework-examples.mjs - do not edit.",
        "export declare const framework: " + JSON.stringify(example.framework) + ";",
        "export declare const component: string;",
        "export declare const variant: string;",
        "/** Mount the example into element; the returned function unmounts it. */",
        "export declare function mount(element: HTMLElement): () => void;",
        "",
      ].join("\n");
      return writeFile(
        join(stagingDir, example.framework, example.component, example.variant + ".d.ts"),
        declaration,
      );
    }),
  );
  console.log("generate-framework-examples: " + compiler.id + ": " + count + " modules");
}

// Swap the finished tree in: remove the old one first (rename cannot replace a
// directory), then move staging into place.
rmSync(outputDir, { recursive: true, force: true });
renameSync(stagingDir, outputDir);

writeFileSync(join(generatedDir, "framework-examples.ts"), await moduleMap(registry, built, examples));
console.log(
  "generate-framework-examples: " +
    built.size +
    " live examples across " +
    new Set(examples.map((example) => example.component)).size +
    " components",
);