#!/usr/bin/env node
// Writes src/generated/registry.json and checks the hand-written docs cover it.
//
// The five trees under src/content/docs/<framework>/components are authored,
// not generated: this script never writes into them. It only fails the build
// when the registry and those pages disagree, so a new component cannot ship
// with missing framework pages or a page that still carries shared
// <FrameworkTabs> instead of its own framework's prose.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
    // Workspace packages expose their TypeScript source under the "dev" export condition.
    const conditions = context.conditions.includes("dev") ? context.conditions : ["dev", ...context.conditions];
    try {
      return nextResolve(specifier, { ...context, conditions });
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
const generatedDir = join(appDir, "src", "generated");
const docsDir = join(appDir, "src", "content", "docs");

const { components } = await import("@bevelo/examples");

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

const frameworks = ["react", "vue", "svelte", "solid", "web-components"];
const problems = [];

for (const framework of frameworks) {
  const componentsDir = join(docsDir, framework, "components");
  const expected = new Set(["index", ...components.map((doc) => doc.name)]);

  for (const doc of components) {
    const page = join(componentsDir, doc.name + ".mdx");
    if (!existsSync(page)) {
      problems.push(framework + ": missing " + doc.name + ".mdx");
      continue;
    }
    if (readFileSync(page, "utf8").includes("<FrameworkTabs")) {
      problems.push(
        framework + "/" + doc.name + ".mdx: uses <FrameworkTabs>; framework pages are authored per framework",
      );
    }
  }

  if (!existsSync(join(componentsDir, "index.mdx"))) {
    problems.push(framework + ": missing components/index.mdx");
  }

  const metaFile = join(componentsDir, "meta.json");
  if (!existsSync(metaFile)) {
    problems.push(framework + ": missing components/meta.json");
    continue;
  }
  const meta = JSON.parse(readFileSync(metaFile, "utf8"));
  const listed = new Set(meta.pages ?? []);
  for (const page of expected) {
    if (!listed.has(page)) {
      problems.push(framework + "/meta.json: missing " + page);
    }
  }
  for (const page of listed) {
    if (!expected.has(page)) {
      problems.push(framework + "/meta.json: stale " + page);
    }
  }
}

if (problems.length > 0) {
  console.error("generate-registry: " + problems.length + " problem(s)");
  for (const problem of problems) {
    console.error("  " + problem);
  }
  process.exit(1);
}

console.log(
  "generate-registry: " +
    components.length +
    " components, " +
    frameworks.length +
    " framework trees checked",
);
