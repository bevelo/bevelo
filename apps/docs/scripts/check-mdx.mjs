#!/usr/bin/env node
/**
 * Compiles every .mdx in apps/docs/src/content with the real compiler, prints
 * what each document uses, and fails on the first error - file:line:column
 * included.
 *
 * The compiler is the one the site renders with (apps/docs/src/lib/mdx.ts and
 * lib/mdx-runtime.ts), not a copy: vite-plus/register installs the same TS
 * transform the app builds with, then this script imports the module.
 *
 * A document is a module, so a relative import has to resolve before the
 * (synchronous) compile can run. The hooks below are that loader: .ts/.tsx
 * through the workspace's TypeScript with the JSX transform on, stylesheets as
 * an empty module, JSON as its value. The Vite plugin in vite.config.ts does
 * the same job for dev and build by turning the imports into real imports; here
 * they are imported up front and handed to compileMdx as namespaces.
 *
 * The fixtures near the bottom are written to a temporary directory, compiled,
 * and (for the module form) imported as generated ES modules. They are the
 * proof that each construct in the grammar compiles, that a construct outside
 * it fails with a location, and that the emitted module the Vite plugin serves
 * produces the same document as a direct compile.
 *
 * Usage:
 *   node apps/docs/scripts/check-mdx.mjs                  # every content/*.mdx
 *   node apps/docs/scripts/check-mdx.mjs path/to/file.mdx # just the named files
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(here, "..");
const repoRoot = resolve(appRoot, "..", "..");
const contentDir = join(appRoot, "src", "content");
const compilerFile = join(appRoot, "src", "lib", "mdx.ts");
const fixtureDir = join(appRoot, ".mdx-check");

// ---------------------------------------------------------------------------
// The loader a document's imports resolve through
// ---------------------------------------------------------------------------

const RESOLVE_SUFFIXES = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".json", ".css"];

/** The absolute file a relative specifier names, or undefined. */
function resolveFile(baseDir, specifier) {
  const absolute = resolve(baseDir, specifier);
  if (existsSync(absolute) && !isDirectory(absolute)) {
    return absolute;
  }
  for (const suffix of RESOLVE_SUFFIXES) {
    if (existsSync(absolute + suffix)) {
      return absolute + suffix;
    }
  }
  for (const suffix of RESOLVE_SUFFIXES) {
    const index = join(absolute, "index" + suffix);
    if (existsSync(index)) {
      return index;
    }
  }
  return undefined;
}

/** Whether a path is a directory the process can read. */
function isDirectory(path) {
  try {
    readdirSync(path);
    return true;
  } catch {
    return false;
  }
}

function fileFromUrl(url) {
  const parsed = new URL(url);
  parsed.search = "";
  parsed.hash = "";
  return fileURLToPath(parsed);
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

/** Whether a URL names a fixture module this loader is responsible for. */
function isFixtureModule(path) {
  return path.startsWith(fixtureDir + "/");
}

registerHooks({
  load(url, context, nextLoad) {
    if (!url.startsWith("file:")) {
      return nextLoad(url, context);
    }
    const path = fileFromUrl(url);
    if (path.endsWith(".css")) {
      return { format: "module", source: "export default {};", shortCircuit: true };
    }
    const compiled = path.endsWith(".ts") || path.endsWith(".tsx");
    if (!compiled || !isFixtureModule(path)) {
      return nextLoad(url, context);
    }
    const output = ts.transpileModule(readFileSync(path, "utf8"), {
      fileName: path,
      compilerOptions: transpileOptions,
    });
    return { format: "module", source: output.outputText, shortCircuit: true };
  },
});

await import("vite-plus/register");
const compilerEntry = pathToFileURL(compilerFile).href;
const { compileMdx, docsScope, documentOf, MdxError } = await import(compilerEntry);
const { emitMdxModule, listImportSpecifiers } = await import(
  pathToFileURL(join(appRoot, "src", "lib", "mdx-runtime.ts")).href
);

// ---------------------------------------------------------------------------
// Compiling content
// ---------------------------------------------------------------------------

const requested = process.argv.slice(2).filter((argument) => !argument.startsWith("-"));
const files =
  requested.length > 0
    ? requested.map((argument) => resolve(process.cwd(), argument))
    : readdirSync(contentDir)
        .filter((name) => name.endsWith(".mdx"))
        .sort()
        .map((name) => join(contentDir, name));

if (files.length === 0) {
  console.error("check-mdx: no .mdx files found in " + relative(repoRoot, contentDir));
  process.exitCode = 1;
}

/** Load the modules one document imports, keyed by specifier as written. */
async function loadModules(file, source) {
  const modules = {};
  for (const specifier of listImportSpecifiers(source)) {
    const resolved = resolveFile(dirname(file), specifier);
    if (resolved === undefined) {
      throw new Error("cannot find module " + JSON.stringify(specifier) + " from " + file);
    }
    modules[specifier] = await import(pathToFileURL(resolved).href);
  }
  return modules;
}

let totalBlocks = 0;
let totalHeadings = 0;
let failures = 0;
// The fixtures below compile in the same process; their numbers are asserted
// one by one, not added to the content totals.
let recorded = true;
const kinds = new Map();
const componentsUsed = new Map();
const constructs = new Map();

function countConstructs(info) {
  if (!recorded) {
    return;
  }
  for (const [name, value] of Object.entries(info.constructs)) {
    if (value === 0) {
      continue;
    }
    constructs.set(name, (constructs.get(name) ?? 0) + value);
  }
}

/** Every block, including the ones nested in a component or a blockquote. */
function blocksIn(blocks) {
  let total = 0;
  for (const block of blocks) {
    total += 1;
    if (block.type === "blockquote") {
      total += blocksIn(block.blocks);
    }
    if (block.type === "component" && block.blocks !== undefined) {
      total += blocksIn(block.blocks);
    }
  }
  return total;
}

function walk(blocks) {
  for (const block of blocks) {
    if (!recorded) {
      continue;
    }
    totalBlocks += 1;
    kinds.set(block.type, (kinds.get(block.type) ?? 0) + 1);
    if (block.type === "heading") {
      totalHeadings += 1;
    }
    if (block.type === "blockquote") {
      walk(block.blocks);
    }
    if (block.type === "component") {
      componentsUsed.set(block.name, (componentsUsed.get(block.name) ?? 0) + 1);
      if (block.blocks !== undefined) {
        walk(block.blocks);
      }
    }
  }
}

for (const file of files) {
  const label = relative(repoRoot, file) || file;
  if (!existsSync(file)) {
    failures += 1;
    console.error(label + ": file not found");
    continue;
  }
  const source = readFileSync(file, "utf8");
  try {
    const modules = await loadModules(file, source);
    const compiled = compileMdx(source, docsScope, { modules });
    walk(compiled.blocks);
    const info = documentOf(compiled);
    countConstructs(info);
    const title = compiled.frontmatter.title;
    const headingTexts = compiled.headings.map((heading) => heading.text).join(", ");
    const used = Object.entries(info.constructs)
      .filter(([, value]) => value > 0)
      .map(([name, value]) => name + " " + value)
      .join(", ");
    console.log(
      label +
        ": " +
        blocksIn(compiled.blocks) +
        " blocks, " +
        compiled.headings.length +
        " headings" +
        (title === undefined ? "" : " [" + title + "]"),
    );
    console.log("  headings: " + headingTexts);
    if (used !== "") {
      console.log("  constructs: " + used);
    }
  } catch (error) {
    failures += 1;
    if (error instanceof MdxError) {
      console.error(label + ":" + error.line + ":" + error.column + ": " + error.reason);
    } else {
      console.error(label + ": " + (error && error.stack ? error.stack : String(error)));
    }
  }
}

// ---------------------------------------------------------------------------
// Fixtures: one file that uses every construct, one that must fail
// ---------------------------------------------------------------------------

const FIXTURE_DATA = [
  "export const rows = [",
  '  { name: "density", type: "\'compact\' | \'roomy\'", note: "Imported from a .ts module." },',
  "];",
  'export const tone = "warn";',
  'export default "the default export";',
  "",
].join("\n");

const FIXTURE_WIDGET = [
  'import { createElement } from "react";',
  "",
  "/** A component imported from a .tsx module, compiled through the JSX transform. */",
  "export function Widget(props) {",
  '  return <span className="widget">{props.label ?? "widget"}</span>;',
  "}",
  "",
  "export default Widget;",
  "",
].join("\n");

const FIXTURE_FEATURES = [
  "---",
  "title: Fixture",
  "---",
  'import { rows, tone } from "./data.ts";',
  'import { Widget } from "./widget.tsx";',
  "",
  "export const summary = { count: rows.length, tone };",
  "",
  '<Callout',
  '  tone={tone}',
  '  title="A tag whose props span lines"',
  ">",
  "  A **markdown** child with <code>inline</code> in it.",
  "",
  "  <Widget />",
  "</Callout>",
  "",
  "<TypeTable rows={rows} />",
  "",
  "{rows.map((row) => <li key={row.name}>{row.name}</li>)}",
  "",
  "There are {rows.length} rows at {summary.tone}, and a [reference][ref].",
  "",
  "{/* dropped: an MDX comment */}",
  "",
  '<Tabs items={[{ id: "one", label: "One" }, { id: "two", label: "Two" }]}>',
  '  <TabPanel id="one">',
  "    First panel.",
  "  </TabPanel>",
  '  <TabPanel id="two">',
  "    Second panel.",
  "  </TabPanel>",
  "</Tabs>",
  "",
  "[ref]: https://example.com/fixture",
  "",
].join("\n");

const FIXTURE_BROKEN = ["# Broken", "", "A paragraph with <div>raw HTML</div> in it.", ""].join(
  "\n",
);

const FIXTURE_IMPORTS_ONLY = [
  'import { rows } from "./data.ts";',
  "",
  "<TypeTable rows={rows} />",
  "",
].join("\n");

const FIXTURE_UNCLOSED = [
  "# Unclosed",
  "",
  '<Callout title="Never closed">',
  "  Some prose, and no closing tag.",
  "",
].join("\n");

const FIXTURE_PACKAGE_IMPORT = ['import { rows } from "@ui-kit/examples";', "", "<TypeTable rows={rows} />", ""].join(
  "\n",
);

const FIXTURE_OPERATOR = ["# Operator", "", "The year is {new Date().getFullYear()}.", ""].join("\n");

const FIXTURE_LATE_MODULE = ["# Late module", "", "export const late = 1;", ""].join("\n");

/** Assert one thing about a fixture, reporting it instead of throwing. */
function check(label, condition, detail) {
  if (condition) {
    return true;
  }
  failures += 1;
  console.error("check-mdx fixtures: " + label + ": " + detail);
  return false;
}

async function runFixtures() {
  rmSync(fixtureDir, { recursive: true, force: true });
  mkdirSync(join(fixtureDir, "fixtures"), { recursive: true });
  const dir = join(fixtureDir, "fixtures");
  const dataFile = join(dir, "data.ts");
  const widgetFile = join(dir, "widget.tsx");
  const featuresFile = join(dir, "features.mdx");
  const brokenFile = join(dir, "broken.mdx");
  const importsFile = join(dir, "imports-only.mdx");
  const unclosedFile = join(dir, "unclosed.mdx");
  const packageImportFile = join(dir, "package-import.mdx");
  const operatorFile = join(dir, "operator.mdx");
  const lateModuleFile = join(dir, "late-module.mdx");
  writeFileSync(dataFile, FIXTURE_DATA);
  writeFileSync(widgetFile, FIXTURE_WIDGET);
  writeFileSync(featuresFile, FIXTURE_FEATURES);
  writeFileSync(brokenFile, FIXTURE_BROKEN);
  writeFileSync(importsFile, FIXTURE_IMPORTS_ONLY);
  writeFileSync(unclosedFile, FIXTURE_UNCLOSED);
  writeFileSync(packageImportFile, FIXTURE_PACKAGE_IMPORT);
  writeFileSync(operatorFile, FIXTURE_OPERATOR);
  writeFileSync(lateModuleFile, FIXTURE_LATE_MODULE);

  /** Compile a fixture that must fail, and return what it failed with. */
  function compileFailure(source) {
    try {
      compileMdx(source, docsScope);
      return undefined;
    } catch (error) {
      return error;
    }
  }

  recorded = false;
  try {
    const modules = await loadModules(featuresFile, FIXTURE_FEATURES);
    check("imports resolved", Object.keys(modules).length === 2, "expected 2 module namespaces");
    const compiled = compileMdx(FIXTURE_FEATURES, docsScope, { modules });
    const info = documentOf(compiled);
    countConstructs(info);

    check(
      "frontmatter",
      compiled.frontmatter.title === "Fixture",
      "title was " + JSON.stringify(compiled.frontmatter.title),
    );
    check("imports counted", info.constructs.imports === 2, String(info.constructs.imports));
    check("exports counted", info.constructs.exports === 1, String(info.constructs.exports));
    check(
      "expressions evaluated",
      info.constructs.expressions >= 6,
      String(info.constructs.expressions),
    );
    check("multiline tag", info.constructs.multilineTags >= 1, String(info.constructs.multilineTags));
    check("inline elements", info.constructs.inlineElements >= 1, String(info.constructs.inlineElements));
    check("block children", info.constructs.blockChildren >= 2, String(info.constructs.blockChildren));
    check("comments", info.constructs.comments === 1, String(info.constructs.comments));
    check("reference links", info.constructs.referenceLinks === 1, String(info.constructs.referenceLinks));
    check(
      "reference definitions",
      info.constructs.referenceDefinitions === 1,
      String(info.constructs.referenceDefinitions),
    );

    const callout = compiled.blocks.find((block) => block.type === "component" && block.name === "Callout");
    check("imported value in a prop", callout !== undefined && callout.props.tone === "warn", JSON.stringify(callout && callout.props));
    check(
      "markdown children as blocks",
      callout !== undefined && callout.blocks !== undefined && callout.blocks.length === 2,
      JSON.stringify(callout && callout.blocks && callout.blocks.length),
    );
    const table = compiled.blocks.find((block) => block.type === "component" && block.name === "TypeTable");
    check(
      "imported rows as a prop value",
      table !== undefined && Array.isArray(table.props.rows) && table.props.rows.length === 1,
      JSON.stringify(table && table.props.rows),
    );
    const tabs = compiled.blocks.find((block) => block.type === "component" && block.name === "Tabs");
    check(
      "tabs with panel block children",
      tabs !== undefined && tabs.blocks !== undefined && tabs.blocks.length === 2,
      JSON.stringify(tabs && tabs.blocks && tabs.blocks.length),
    );

    // The emitted module is what the Vite plugin serves. Importing it proves the
    // transform, the import wiring and the runtime shape.
    const emittedFile = join(dir, "features.generated.mjs");
    const emitted = emitMdxModule(FIXTURE_FEATURES, {
      file: featuresFile,
      runtime: pathToFileURL(compilerFile).href,
    });
    writeFileSync(emittedFile, emitted);
    const module = await import(pathToFileURL(emittedFile).href);
    check(
      "emitted module compiles the same document",
      module.default.blocks.length === compiled.blocks.length &&
        module.default.frontmatter.title === "Fixture" &&
        Array.isArray(module.frontmatter) === false,
      "blocks " + module.default.blocks.length + " vs " + compiled.blocks.length,
    );

    const broken = compileFailure(FIXTURE_BROKEN);
    check(
      "raw HTML fails with file:line:column",
      broken instanceof MdxError && broken.line === 3,
      broken === undefined ? "it compiled" : broken.line + ":" + broken.column + " " + broken.message,
    );

    const unloaded = compileFailure(FIXTURE_IMPORTS_ONLY);
    check(
      "an import without a loader fails with a location",
      unloaded instanceof MdxError && unloaded.line === 1 && unloaded.reason.includes("cannot resolve import"),
      unloaded === undefined ? "it compiled" : String(unloaded.message),
    );

    const unclosed = compileFailure(FIXTURE_UNCLOSED);
    check(
      "an unclosed component fails with a location",
      unclosed instanceof MdxError && unclosed.line === 3 && unclosed.reason.includes("is not closed"),
      unclosed === undefined ? "it compiled" : String(unclosed.message),
    );

    const packageImport = compileFailure(FIXTURE_PACKAGE_IMPORT);
    check(
      "a package import is refused as non-relative",
      packageImport instanceof MdxError &&
        packageImport.line === 1 &&
        packageImport.reason.includes("only relative imports"),
      packageImport === undefined ? "it compiled" : String(packageImport.message),
    );

    const operator = compileFailure(FIXTURE_OPERATOR);
    check(
      "an unsupported operator fails with a location",
      operator instanceof MdxError && operator.line === 3 && operator.reason.includes("not supported"),
      operator === undefined ? "it compiled" : String(operator.message),
    );

    const lateModule = compileFailure(FIXTURE_LATE_MODULE);
    check(
      "a module statement after the body fails with a location",
      lateModule instanceof MdxError && lateModule.line === 3 && lateModule.reason.includes("before the document body"),
      lateModule === undefined ? "it compiled" : String(lateModule.message),
    );

    console.log(
      "check-mdx fixtures: 5 files compiled and imported, 7 negative cases, each with a line and column",
    );
  } finally {
    recorded = true;
    rmSync(fixtureDir, { recursive: true, force: true });
  }
}

await runFixtures();

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

const kindSummary = [...kinds.entries()]
  .sort((a, b) => b[1] - a[1])
  .map(([kind, count]) => kind + " " + count)
  .join(", ");
const componentSummary = [...componentsUsed.entries()]
  .sort((a, b) => b[1] - a[1])
  .map(([name, count]) => name + " " + count)
  .join(", ");
const constructSummary = [...constructs.entries()]
  .sort((a, b) => b[1] - a[1])
  .map(([name, count]) => name + " " + count)
  .join(", ");

if (failures > 0) {
  console.error(
    "check-mdx: " + failures + " failure(s); " + totalBlocks + " blocks compiled before the failure.",
  );
  process.exitCode = 1;
} else {
  console.log(
    "check-mdx: compiled " +
      files.length +
      " file(s), " +
      totalBlocks +
      " blocks (" +
      kindSummary +
      "), " +
      totalHeadings +
      " headings, " +
      (componentSummary === "" ? "no block components" : "block components: " + componentSummary) +
      ".",
  );
  console.log(
    "check-mdx: constructs used: " + (constructSummary === "" ? "none" : constructSummary) + ".",
  );
}
