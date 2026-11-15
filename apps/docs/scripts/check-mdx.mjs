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
const { emitMdxModule, listImageSources, listImportSpecifiers } = await import(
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
    // A relative specifier resolves against the file; a package specifier is
    // the app's own dependency, so Node's resolver is the loader for it.
    const resolved = specifier.startsWith(".")
      ? resolveFile(dirname(file), specifier)
      : undefined;
    if (resolved === undefined && specifier.startsWith(".")) {
      throw new Error("cannot find module " + JSON.stringify(specifier) + " from " + file);
    }
    modules[specifier] =
      resolved === undefined
        ? await import(specifier)
        : await import(pathToFileURL(resolved).href);
  }
  return modules;
}

/**
 * Resolve the relative images one document names the way the Vite plugin does:
 * each is a file beside the .mdx, and its URL is what the loader hands the
 * compiler. A missing file is the loader's error, not a silent broken path.
 */
function loadAssets(file, source) {
  const assets = {};
  for (const src of listImageSources(source)) {
    const absolute = resolve(dirname(file), src);
    if (!existsSync(absolute)) {
      throw new Error("cannot find image " + JSON.stringify(src) + " from " + file);
    }
    assets[src] = pathToFileURL(absolute).href;
  }
  return assets;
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
    const assets = loadAssets(file, source);
    const compiled = compileMdx(source, docsScope, { modules, assets });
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

/** Every markdown/expression construct added in v3, one positive fixture. */
const FIXTURE_V3 = [
  "---",
  "title: Fixture v3",
  "---",
  'import { examples } from "@ui-kit/examples";',
  'import { rows, tone } from "./data.ts";',
  "",
  'export default { name: "fixture-v3", version: 3 };',
  "",
  "export const summary = { rows: rows.length, tone };",
  "",
  "Setext makes a level one heading",
  "=====================================",
  "",
  "Setext makes a level two heading",
  "-------------------------------------",
  "",
  "A paragraph with ~~struck text~~, an escaped \\*literal star\\*, an escaped \\`code\\` and a",
  "\\[bracket\\] that is text, plus a [link](https://example.com).",
  "",
  "An image: ![A small dot](shot.png), a remote one ![Remote](https://example.com/dot.png)",
  "and a data URL ![Inline](data:image/svg+xml;base64,PHN2Zy8+).",
  "",
  "A footnote reference[^note] and a second one[^second].",
  "",
  "    An indented code block is four spaces,",
  "    and keeps its own indentation.",
  "",
  "- A bullet item with a continuation line,",
  "  which joins the item's paragraph.",
  "- A second item.",
  "  - A nested bullet, one level down.",
  "    - And another, two levels down.",
  "  1. A nested ordered item under the bullet.",
  "- A third item.",
  "",
  "1. An ordered item.",
  "2. Another ordered item, with a nested bullet:",
  "   - Nested under ordered.",
  "3. Last.",
  "",
  '<div class="fixture-note">',
  "  A raw div with a class, holding **markdown** children.",
  "</div>",
  "",
  "Inline raw HTML: <kbd>Tab</kbd>,<br>,<sup>sup</sup>,<small>small</small>,",
  '<mark>marked</mark> and a <span class="fixture-span">span with a class</span>.',
  "",
  "new constructs a scope value: {new Plan(3).describe()}, and instanceof says the",
  "same of {new Plan(1) instanceof Plan}. typeof says {typeof calloutTone}, and an",
  "optional chain off a missing index is {typeRows[9]?.name}.",
  "",
  "Spread copies an array ({[...gridNames].join(\", \")}), an object",
  "({{ ...typeRows[0] }.name}) and an argument list ({describeList(...gridNames)}).",
  "",
  "Regex {/button/i.test(\"Button\")}, void {typeof void 0}, in {\"name\" in typeRows[0]}, and a",
  "fragment {<>a fragment with <strong>bold</strong> inside</>}.",
  "",
  "The document's default export is named {default.name} at version {default.version}.",
  "",
  '<Callout title="Conditional child">',
  '  {gridNames.length > 0 && <ExampleRef id="button-basic" />}',
  "</Callout>",
  "",
  "[^note]: The first footnote definition.",
  "[^second]: The second one.",
  "",
].join("\n");

const FIXTURE_OPERATOR = ["# Operator", "", "{async () => 1}", ""].join("\n");

/** The v3 negatives: each must fail, with a line and a column. */
const FIXTURE_RAW_TABLE = ["# Raw table", "", 'A <table class="grid">cell</table> in prose.', ""].join("\n");

const FIXTURE_RAW_DIV_NO_CLASS = ["# Raw div", "", "<div>A div with no class.</div>", ""].join("\n");

const FIXTURE_RELATIVE_IMAGE = ["# Image", "", "A ![shot](shot.png) with no asset loader.", ""].join("\n");

const FIXTURE_STRIKE_OPEN = ["# Strike", "", "A ~~strike that never closes.", ""].join("\n");

const FIXTURE_UNKNOWN_FOOTNOTE = ["# Footnote", "", "An unknown reference[^missing].", ""].join("\n");

const FIXTURE_DUPLICATE_FOOTNOTE = [
  "# Duplicate footnote",
  "",
  "A reference[^same].",
  "",
  "[^same]: The first definition.",
  "[^same]: The second definition.",
  "",
].join("\n");

const FIXTURE_SETEXT_ORPHAN = ["# Setext", "", "===", ""].join("\n");

const FIXTURE_SPREAD_PROPS = [
  "# Spread props",
  "",
  "{<span {...typeRows} />}",
  "",
].join("\n");

const FIXTURE_BAD_ESCAPE = ["# Escape", "", "An escaped \\q is not punctuation.", ""].join("\n");

const FIXTURE_MALFORMED_IMAGE = ["# Image", "", "A ![alt](src with spaces).", ""].join("\n");

const FIXTURE_UNCLOSED_FRAGMENT = ["# Fragment", "", "{<>text and no close}", ""].join("\n");

const FIXTURE_MISSING_PACKAGE_EXPORT = [
  'import { notAnExport } from "@ui-kit/examples";',
  "",
  "An import that names no export.",
  "",
].join("\n");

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
  const operatorFile = join(dir, "operator.mdx");
  const lateModuleFile = join(dir, "late-module.mdx");
  const v3File = join(dir, "v3.mdx");
  const imageFile = join(dir, "shot.png");
  const rawTableFile = join(dir, "raw-table.mdx");
  const rawDivFile = join(dir, "raw-div.mdx");
  const relativeImageFile = join(dir, "relative-image.mdx");
  const strikeFile = join(dir, "strike.mdx");
  const unknownFootnoteFile = join(dir, "unknown-footnote.mdx");
  const duplicateFootnoteFile = join(dir, "duplicate-footnote.mdx");
  const setextOrphanFile = join(dir, "setext-orphan.mdx");
  const spreadPropsFile = join(dir, "spread-props.mdx");
  const badEscapeFile = join(dir, "bad-escape.mdx");
  const malformedImageFile = join(dir, "malformed-image.mdx");
  const unclosedFragmentFile = join(dir, "unclosed-fragment.mdx");
  const missingExportFile = join(dir, "missing-export.mdx");
  writeFileSync(dataFile, FIXTURE_DATA);
  writeFileSync(widgetFile, FIXTURE_WIDGET);
  writeFileSync(featuresFile, FIXTURE_FEATURES);
  writeFileSync(brokenFile, FIXTURE_BROKEN);
  writeFileSync(importsFile, FIXTURE_IMPORTS_ONLY);
  writeFileSync(unclosedFile, FIXTURE_UNCLOSED);
  writeFileSync(operatorFile, FIXTURE_OPERATOR);
  writeFileSync(lateModuleFile, FIXTURE_LATE_MODULE);
  writeFileSync(v3File, FIXTURE_V3);
  writeFileSync(imageFile, "");
  writeFileSync(rawTableFile, FIXTURE_RAW_TABLE);
  writeFileSync(rawDivFile, FIXTURE_RAW_DIV_NO_CLASS);
  writeFileSync(relativeImageFile, FIXTURE_RELATIVE_IMAGE);
  writeFileSync(strikeFile, FIXTURE_STRIKE_OPEN);
  writeFileSync(unknownFootnoteFile, FIXTURE_UNKNOWN_FOOTNOTE);
  writeFileSync(duplicateFootnoteFile, FIXTURE_DUPLICATE_FOOTNOTE);
  writeFileSync(setextOrphanFile, FIXTURE_SETEXT_ORPHAN);
  writeFileSync(spreadPropsFile, FIXTURE_SPREAD_PROPS);
  writeFileSync(badEscapeFile, FIXTURE_BAD_ESCAPE);
  writeFileSync(malformedImageFile, FIXTURE_MALFORMED_IMAGE);
  writeFileSync(unclosedFragmentFile, FIXTURE_UNCLOSED_FRAGMENT);
  writeFileSync(missingExportFile, FIXTURE_MISSING_PACKAGE_EXPORT);

  /** Compile a fixture that must fail, and return what it failed with. */
  function compileFailure(source, options) {
    try {
      compileMdx(source, docsScope, options);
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

    // ---- v3: every construct added for the rest of the standard syntax ----
    const v3Modules = await loadModules(v3File, FIXTURE_V3);
    const v3Assets = loadAssets(v3File, FIXTURE_V3);
    check(
      "a package import resolves through the loader",
      Object.keys(v3Modules).length === 2 && Array.isArray(v3Modules["@ui-kit/examples"].examples),
      Object.keys(v3Modules).join(", "),
    );
    const v3 = compileMdx(FIXTURE_V3, docsScope, { modules: v3Modules, assets: v3Assets });
    const v3Info = documentOf(v3);
    countConstructs(v3Info);

    const headingAt = (at) => v3.headings[at];
    check(
      "setext heading, level one",
      headingAt(0)?.depth === 1 && headingAt(0)?.text === "Setext makes a level one heading",
      JSON.stringify(headingAt(0)),
    );
    check(
      "setext heading, level two",
      headingAt(1)?.depth === 2 && headingAt(1)?.text === "Setext makes a level two heading",
      JSON.stringify(headingAt(1)),
    );
    check("setext counted", v3Info.constructs.setextHeadings === 2, String(v3Info.constructs.setextHeadings));

    function inlineRuns(at = v3.blocks) {
      const runs = [];
      for (const block of at) {
        if (block.type === "paragraph") {
          runs.push(...block.inline);
        }
        if (block.type === "blockquote") {
          runs.push(...inlineRuns(block.blocks));
        }
      }
      return runs;
    }
    const runs = inlineRuns();
    const textRuns = runs.filter((run) => run.type === "text").map((run) => run.text).join("");
    check(
      "strikethrough",
      runs.some((run) => run.type === "strike" && run.text === "struck text"),
      JSON.stringify(runs.filter((run) => run.type === "strike")),
    );
    check(
      "backslash escapes",
      textRuns.includes("*literal star*") && textRuns.includes("`code`") && textRuns.includes("[bracket]"),
      JSON.stringify(textRuns.slice(0, 120)),
    );
    check("escapes counted", v3Info.constructs.escapes === 6, String(v3Info.constructs.escapes));

    const images = runs.filter((run) => run.type === "image");
    check("images", images.length === 3, String(images.length));
    check(
      "a relative image is resolved by the loader",
      images[0]?.src === v3Assets["shot.png"],
      JSON.stringify(images[0] && images[0].src),
    );
    check(
      "absolute and remote images stay attributes",
      images[1]?.src === "https://example.com/dot.png" &&
        images[2]?.src === "data:image/svg+xml;base64,PHN2Zy8+",
      JSON.stringify(images.map((image) => image.src)),
    );
    check("images counted", v3Info.constructs.images === 3, String(v3Info.constructs.images));

    const footnotes = v3.blocks.filter((block) => block.type === "footnotes");
    check(
      "footnotes render at the end of the document",
      footnotes.length === 1 &&
        v3.blocks[v3.blocks.length - 1]?.type === "footnotes" &&
        footnotes[0].items.length === 2 &&
        footnotes[0].items[0].number === 1 &&
        footnotes[0].items[1].label === "second",
      JSON.stringify(footnotes.map((block) => block.items.map((item) => [item.label, item.number]))),
    );
    check(
      "footnote references are numbered",
      runs.filter((run) => run.type === "footnoteRef").map((run) => run.number).join(",") === "1,2",
      JSON.stringify(runs.filter((run) => run.type === "footnoteRef")),
    );
    check(
      "footnotes counted",
      v3Info.constructs.footnotes === 2 && v3Info.constructs.footnoteDefinitions === 2,
      v3Info.constructs.footnotes + "/" + v3Info.constructs.footnoteDefinitions,
    );

    const firstList = v3.blocks.find((block) => block.type === "list");
    check(
      "a continuation line joins its item",
      firstList !== undefined &&
        firstList.items[0].inline.map((run) => (run.type === "text" ? run.text : "")).join("").includes("which joins the item's paragraph"),
      JSON.stringify(firstList && firstList.items[0].inline),
    );
    const nested = firstList?.items[1]?.blocks?.find((block) => block.type === "list");
    const deeper = nested?.items[0]?.blocks?.find((block) => block.type === "list");
    check(
      "nested lists at any depth (bullet and ordered)",
      nested !== undefined &&
        deeper !== undefined &&
        nested.ordered === false &&
        deeper.ordered === false &&
        firstList !== undefined &&
        firstList.items[1].blocks !== undefined &&
        firstList.items[1].blocks.some((block) => block.type === "list" && block.ordered),
      JSON.stringify(nested && nested.items.map((item) => item.inline)),
    );
    check(
      "nested lists counted",
      v3Info.constructs.nestedLists >= 3 && v3Info.constructs.listContinuations >= 1,
      v3Info.constructs.nestedLists + "/" + v3Info.constructs.listContinuations,
    );

    const indented = v3.blocks.find((block) => block.type === "code" && block.lang === "");
    check(
      "indented code block",
      indented !== undefined && indented.text.startsWith("An indented code block is four spaces,"),
      JSON.stringify(indented && indented.text),
    );
    check(
      "indented code counted",
      v3Info.constructs.indentedCodeBlocks === 1,
      String(v3Info.constructs.indentedCodeBlocks),
    );

    const rawDiv = v3.blocks.find((block) => block.type === "component" && block.name === "div");
    check(
      "a raw div with a class holds markdown children",
      rawDiv !== undefined &&
        rawDiv.component === "div" &&
        rawDiv.props.className === "fixture-note" &&
        rawDiv.blocks !== undefined &&
        rawDiv.blocks.length === 1 &&
        rawDiv.blocks[0].type === "paragraph",
      JSON.stringify(rawDiv && rawDiv.props),
    );
    const span = runs.find((run) => run.type === "element" && run.name === "span");
    const br = runs.find((run) => run.type === "element" && run.name === "br");
    check(
      "inline raw HTML: span with a class, and br as a void element",
      span !== undefined && span.props.className === "fixture-span" && br !== undefined,
      JSON.stringify(span && span.props),
    );
    check(
      "raw HTML counted",
      v3Info.constructs.rawHtml === 7,
      String(v3Info.constructs.rawHtml),
    );

    check(
      "export default is usable by the document",
      v3Info.constructs.exports === 2 &&
        runs.some((run) => run.type === "expression" && run.value === "fixture-v3") &&
        runs.some((run) => run.type === "expression" && run.value === 3),
      JSON.stringify(runs.filter((run) => run.type === "expression").map((run) => run.value)),
    );
    check(
      "package import",
      v3Info.constructs.packageImports === 1,
      String(v3Info.constructs.packageImports),
    );

    check(
      "new and instanceof",
      v3Info.constructs.new === 2 && v3Info.constructs.instanceof === 1,
      v3Info.constructs.new + "/" + v3Info.constructs.instanceof,
    );
    check(
      "typeof and void",
      v3Info.constructs.typeof === 2 && v3Info.constructs.void === 1,
      v3Info.constructs.typeof + "/" + v3Info.constructs.void,
    );
    check(
      "optional chaining",
      v3Info.constructs.optionalChaining === 1 &&
        runs.some((run) => run.type === "expression" && run.value === undefined),
      String(v3Info.constructs.optionalChaining),
    );
    check(
      "spread in arrays, objects and calls",
      v3Info.constructs.spread === 3 &&
        runs.some((run) => run.type === "expression" && run.value === "button, tabs, menu"),
      String(v3Info.constructs.spread),
    );
    check(
      "regex literal and in",
      v3Info.constructs.regex === 1 &&
        runs.some((run) => run.type === "expression" && run.value === true),
      v3Info.constructs.regex + "/" + v3Info.constructs.in,
    );
    check(
      "JSX fragment",
      v3Info.constructs.fragment === 1 &&
        runs.some((run) => run.type === "expression" && run.value !== null && typeof run.value === "object"),
      String(v3Info.constructs.fragment),
    );

    const conditional = v3.blocks.find(
      (block) =>
        block.type === "component" &&
        block.name === "Callout" &&
        block.props.title === "Conditional child",
    );
    check(
      "conditional children: <A>{cond && <B/>}</A>",
      conditional !== undefined &&
        conditional.blocks !== undefined &&
        conditional.blocks.length === 1 &&
        conditional.blocks[0].type === "expression" &&
        conditional.blocks[0].value !== null &&
        typeof conditional.blocks[0].value === "object",
      JSON.stringify(conditional && conditional.blocks && conditional.blocks.map((block) => block.type)),
    );

    const v3Emitted = emitMdxModule(FIXTURE_V3, {
      file: v3File,
      runtime: pathToFileURL(compilerFile).href,
    });
    check(
      "the emitted module resolves a relative image through new URL(., import.meta.url)",
      v3Emitted.includes('assets: { "shot.png": new URL("shot.png", import.meta.url).href }'),
      v3Emitted.split("\n").filter((line) => line.includes("assets")).join(" / "),
    );
    check(
      "the emitted module keeps a package import as a real import",
      v3Emitted.includes('from "@ui-kit/examples"'),
      v3Emitted.split("\n").filter((line) => line.includes("@ui-kit/examples")).join(" / "),
    );
    const v3EmittedFile = join(dir, "v3.generated.mjs");
    writeFileSync(v3EmittedFile, v3Emitted);
    const v3Imported = await import(pathToFileURL(v3EmittedFile).href);
    check(
      "the emitted v3 module compiles the same document",
      v3Imported.default.blocks.length === v3.blocks.length &&
        v3Imported.headings.length === v3.headings.length,
      v3Imported.default.blocks.length + " vs " + v3.blocks.length,
    );

    /** Assert that a fixture fails at one line with one reason fragment. */
    function checkFailure(label, source, line, fragment, options) {
      const error = compileFailure(source, options);
      check(
        label,
        error instanceof MdxError && error.line === line && error.reason.includes(fragment) && error.column > 0,
        error === undefined ? "it compiled" : String(error.message),
      );
    }

    checkFailure("a raw table fails with a location", FIXTURE_RAW_TABLE, 3, "raw HTML <table> is not allowed");
    checkFailure("a raw div without a class fails", FIXTURE_RAW_DIV_NO_CLASS, 3, "needs a quoted class");
    checkFailure(
      "a relative image without an asset loader fails",
      FIXTURE_RELATIVE_IMAGE,
      3,
      "cannot resolve image",
    );
    checkFailure("an unclosed strikethrough fails", FIXTURE_STRIKE_OPEN, 3, "strikethrough is not closed");
    checkFailure("an unknown footnote fails", FIXTURE_UNKNOWN_FOOTNOTE, 3, "unknown footnote");
    checkFailure(
      "a duplicate footnote definition fails",
      FIXTURE_DUPLICATE_FOOTNOTE,
      6,
      "duplicate footnote definition",
    );
    checkFailure("an orphan setext underline fails", FIXTURE_SETEXT_ORPHAN, 3, "needs a line of text above");
    checkFailure("spread props fail", FIXTURE_SPREAD_PROPS, 3, "spread props are not supported");
    checkFailure("a backslash escape of a letter fails", FIXTURE_BAD_ESCAPE, 3, "backslash escape");
    checkFailure("a malformed image fails", FIXTURE_MALFORMED_IMAGE, 3, "malformed image");
    checkFailure("an unclosed fragment fails", FIXTURE_UNCLOSED_FRAGMENT, 3, "fragment is not closed");
    checkFailure(
      "a package import of a name the package does not export fails",
      FIXTURE_MISSING_PACKAGE_EXPORT,
      1,
      "has no export named",
      { modules: await loadModules(missingExportFile, FIXTURE_MISSING_PACKAGE_EXPORT) },
    );

    const operator = compileFailure(FIXTURE_OPERATOR);
    check(
      "async expressions still fail with a location",
      operator instanceof MdxError && operator.line === 3 && operator.reason.includes("async expressions are not supported"),
      operator === undefined ? "it compiled" : String(operator.message),
    );

    const lateModule = compileFailure(FIXTURE_LATE_MODULE);
    check(
      "a module statement after the body fails with a location",
      lateModule instanceof MdxError && lateModule.line === 3 && lateModule.reason.includes("before the document body"),
      lateModule === undefined ? "it compiled" : String(lateModule.message),
    );

    console.log(
      "check-mdx fixtures: " +
        "2 positive documents compiled and imported, " +
        "17 negative cases, each with a line and column",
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
