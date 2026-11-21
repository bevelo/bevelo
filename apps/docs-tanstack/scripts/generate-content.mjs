#!/usr/bin/env node
// Generates src/content-src/components from the ui-kit registry.
//
// The component pages are generated from @ui-kit/examples (the module that
// ships next to the examples) and @ui-kit/core (the runtime prop schema), so a
// component page cannot drift from the component. A page that needs hand-written
// prose - usage guidance the registry cannot express - lives in
// src/content-authored/components/<name>.mdx instead; this script copies it
// over the generated page, and the guides next to them are authored Markdown
// this script does not touch.
//
// A component page lists every variant the registry has, as one heading and one
// <Example /> marker each. The page, not the marker, decides which component the
// markers render (the route's own), so the MDX stays a list of variants - the
// full list, in registry order - rather than a copy of the example code.
//
// Run by the build and dev scripts before Next starts; also runnable alone with
// "pnpm generate". Adding a component means adding its examples module and
// rerunning this, not writing a page.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

// Node strips types by itself but cannot transform JSX, and the workspace
// packages use extensionless relative imports. These hooks are the same ones
// examples/scripts/ts-hooks.mjs registers for the SSR and accessibility checks.
const RESOLVE_SUFFIXES = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".json"];

/** The file a relative specifier would name if Node allowed the omissions TS does. */
function candidatesFor(baseDir, specifier) {
  const absolute = resolve(baseDir, specifier);
  const found = [];
  if (extname(absolute)) {
    found.push(absolute);
  }
  for (const suffix of RESOLVE_SUFFIXES) {
    found.push(absolute + suffix);
    found.push(join(absolute, "index" + suffix));
  }
  return found;
}

const transpileOptions = {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  jsx: ts.JsxEmit.ReactJSX,
  esModuleInterop: true,
  isolatedModules: true,
  sourceMap: false,
  inlineSourceMap: false,
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (!specifier.startsWith(".") || context.parentURL === undefined) {
        throw error;
      }
      const baseDir = dirname(fileURLToPath(context.parentURL));
      for (const candidate of candidatesFor(baseDir, specifier)) {
        if (existsSync(candidate)) {
          return { url: pathToFileURL(candidate).href, shortCircuit: true };
        }
      }
      throw error;
    }
  },
  load(url, context, nextLoad) {
    if (!url.endsWith(".ts") && !url.endsWith(".tsx")) {
      return nextLoad(url, context);
    }
    const fileName = fileURLToPath(url);
    const source = readFileSync(fileName, "utf8");
    const output = ts.transpileModule(source, { fileName, compilerOptions: transpileOptions });
    return { format: "module", source: output.outputText, shortCircuit: true };
  },
});

const here = dirname(fileURLToPath(import.meta.url));
const appDir = join(here, "..");
// The shared component pages are the framework-pages generator's input, not
// routed docs: they live outside src/content/docs so no /docs/components URL
// resolves to them (the route redirects those URLs to React's pages).
const componentsDir = join(appDir, "src", "content-src", "components");
const authoredDir = join(appDir, "src", "content-authored", "components");
const generatedDir = join(appDir, "src", "generated");

const { components } = await import("@ui-kit/examples");
const core = await import("@ui-kit/core");

/** MDX reads braces and angle brackets as code, so prose about them is escaped. */
function prose(text) {
  return String(text)
    .replaceAll("\\", "\\\\")
    .replaceAll("{", "\\{")
    .replaceAll("}", "\\}")
    .replaceAll("<", "\\<");
}

/** The factory exported under a component's name. */
function factoryFor(component) {
  const exportName =
    component === "switch"
      ? "switchControl"
      : component.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
  const exported = core[exportName];
  return typeof exported === "function" ? exported : undefined;
}

/** The page body for one registry entry. */
function componentPage(doc) {
  const lines = [
    "---",
    "title: " + JSON.stringify(doc.title),
    "description: " + JSON.stringify(doc.description),
    "---",
    "",
    '<ComponentMeta component="' + doc.name + '" />',
    "",
    "## Examples",
    "",
  ];

  // One marker per variant, in registry order, and nothing else: the example
  // itself (its live React tree, its framework tabs, its caption) is rendered by
  // components/example.tsx, and the docs route supplies the component these
  // markers belong to (app/docs/[[...slug]]/page.tsx). Writing the component
  // name 277 times would be the same string repeated, so the marker carries the
  // variant id only and the generated files stay small.
  for (const example of doc.examples) {
    lines.push("### " + prose(example.title), "", '<Example id="' + example.id + '" />', "");
  }

  if (doc.keyboard !== undefined && doc.keyboard.length > 0) {
    lines.push("## Keyboard", "", '<ComponentTable component="' + doc.name + '" />', "");
  }

  if (doc.notes !== undefined && doc.notes.length > 0) {
    lines.push("## Notes", "", '<ComponentNotes component="' + doc.name + '" />', "");
  }

  const props = factoryFor(doc.name)?.props;
  if (props !== undefined && Object.keys(props).length > 0) {
    lines.push("## API", "", '<PropsTable component="' + doc.name + '" />', "");
  }

  return lines.join("\n");
}

// The server components read metadata from this file instead of importing the
// registry, because the registry imports the React adapter, which is client
// code and cannot enter a Server Component's module graph. The examples
// themselves are the only client-side reader.
mkdirSync(generatedDir, { recursive: true });
writeFileSync(
  join(generatedDir, "registry.json"),
  JSON.stringify(
    {
      components: components.map((doc) => ({
        name: doc.name,
        title: doc.title,
        description: doc.description,
        spec: doc.spec,
        keyboard: doc.keyboard,
        notes: doc.notes,
        examples: doc.examples.map((example) => ({
          id: example.id,
          title: example.title,
          description: example.description,
        })),
      })),
    },
    null,
    2,
  ) + "\n",
);

mkdirSync(componentsDir, { recursive: true });

// A component that was removed from the registry should not keep a page.
const names = new Set(components.map((doc) => doc.name));
for (const file of readdirSync(componentsDir)) {
  if (file.endsWith(".mdx") && file !== "index.mdx" && !names.has(file.slice(0, -".mdx".length))) {
    writeFileSync(join(componentsDir, file), "");
  }
}

for (const doc of components) {
  const authored = join(authoredDir, doc.name + ".mdx");
  writeFileSync(
    join(componentsDir, doc.name + ".mdx"),
    existsSync(authored) ? readFileSync(authored, "utf8") : componentPage(doc),
  );
}

writeFileSync(
  join(componentsDir, "index.mdx"),
  [
    "---",
    "title: Components",
    'description: "Every component in the kit: its live examples, keyboard table, notes and the props its runtime schema declares."',
    "---",
    "",
    "<Callout>",
    "  To learn how to use and style the components, see the [guide](../index).",
    "</Callout>",
    "",
    "<ComponentGrid />",
    "",
  ].join("\n"),
);

writeFileSync(
  join(componentsDir, "meta.json"),
  JSON.stringify({ title: "Components", pages: ["index", ...components.map((doc) => doc.name)] }, null, 2) + "\n",
);

const exampleCount = components.reduce((total, doc) => total + doc.examples.length, 0);
console.log(
  "generate-content: " +
    components.length +
    " components, " +
    exampleCount +
    " examples, " +
    (components.length + 1) +
    " pages",
);