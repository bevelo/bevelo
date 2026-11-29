#!/usr/bin/env node
/**
 * Generates the parts table: which components name their inner elements with
 * `data-part`, and the names each one uses.
 *
 * A part is the handle a host takes over with `usePart` (packages/react's
 * primitive layer), so the table is a contract, not prose. It was hand-written
 * once in docs/REACT-PARITY.md and went stale the first time a component
 * started naming a new part. This script removes the hand: it reads the
 * markers out of the source, and writes the two places that show the table.
 *
 * What it writes, both from one parse:
 *
 *   1. scripts/parts.generated.ts - the parts half of the attribute contract
 *      scripts/generate-reference.mjs turns into data-attributes.json.
 *   2. docs/REACT-PARITY.md - the table between the parts:begin / parts:end
 *      comments, so the guide and the page cannot disagree.
 *
 * The parse is the TypeScript AST, not a regular expression, because comments
 * in the sources quote names too ([data-part="panel"] is styled in base.css)
 * and a regex would count those as markers. A marker is either a
 * "data-part": "<name>" property (in an attrs object or anywhere else) or a
 * setAttribute("data-part", "<name>") call. A component with no marker is
 * omitted: it has no parts, rather than an empty row.
 *
 * Usage:
 *   node scripts/parts.mjs           # write both files (what the build runs)
 *   node scripts/parts.mjs --check   # report a stale file and exit 1, write nothing
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(here, "..");
const repoRoot = resolve(appRoot, "..", "..");
const componentsDir = join(repoRoot, "packages", "core", "src", "primitives");
const moduleFile = join(appRoot, "scripts", "parts.generated.ts");
const docFile = join(repoRoot, "docs", "REACT-PARITY.md");
const checkOnly = process.argv.includes("--check");

/** The comments the generated table lives between in docs/REACT-PARITY.md. */
const DOC_BEGIN = "<!-- parts:begin -->";
const DOC_END = "<!-- parts:end -->";

/** A part name is one lowercase word: it is a value of a data attribute. */
const NAME_PATTERN = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/u;

/** The string value of a property name or initializer, where it has one. */
function stringOf(node) {
  if (node === undefined) {
    return undefined;
  }
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  return undefined;
}

/** The name of a property, resolved through a computed ["data-part"] spelling. */
function propertyNameOf(name) {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name)) {
    return name.text;
  }
  if (ts.isComputedPropertyName(name)) {
    return stringOf(name.expression);
  }
  return undefined;
}

/** Whether an expression is x.setAttribute (or a bare setAttribute). */
function isSetAttribute(expression) {
  return (
    (ts.isPropertyAccessExpression(expression) && expression.name.text === "setAttribute") ||
    (ts.isIdentifier(expression) && expression.text === "setAttribute")
  );
}

/** The part names one source file marks, in the order they are written. */
function partNamesIn(file) {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.ES2022,
    true,
  );
  const names = [];
  const record = (name, at) => {
    if (name === undefined) {
      return;
    }
    if (!NAME_PATTERN.test(name)) {
      throw new Error(
        "parts: " +
          file +
          ":" +
          (source.getLineAndCharacterOfPosition(at).line + 1) +
          ' marks data-part "' +
          name +
          '", which is not one lowercase word',
      );
    }
    names.push(name);
  };
  const visit = (node) => {
    // { "data-part": "thumb" } - in an attrs object, a description, or anywhere else.
    if (ts.isPropertyAssignment(node) && propertyNameOf(node.name) === "data-part") {
      record(stringOf(node.initializer), node.getStart(source));
    }
    // element.setAttribute("data-part", "thumb")
    if (ts.isCallExpression(node) && isSetAttribute(node.expression) && node.arguments.length >= 2) {
      const key = node.arguments[0];
      const value = node.arguments[1];
      if (stringOf(key) === "data-part") {
        record(stringOf(value), node.getStart(source));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return [...new Set(names)];
}

/** A locale-independent ordering, so the generated files diff cleanly. */
function compare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * The component a primitive source belongs to. Support modules merge into the
 * component they serve: a `-logic`/`-core`/`-layout` suffix is the extracted
 * pure half of the same component, the `-strict` facades are the component,
 * and dialog-family is the shared panel machinery the dialog row stands for.
 */
function componentFor(file) {
  const base = file.slice(0, -".ts".length);
  if (base === "dialog-family") {
    return "dialog";
  }
  return base.replace(/-(logic|core|layout|strict)$/u, "");
}

/** Every component that names parts: { component, parts }, both alphabetical. */
function readParts() {
  if (!existsSync(componentsDir)) {
    throw new Error("parts: no component sources at " + componentsDir);
  }
  const byComponent = new Map();
  const files = readdirSync(componentsDir)
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".d.ts") && !name.endsWith(".test.ts"))
    .sort();
  for (const name of files) {
    const parts = partNamesIn(join(componentsDir, name));
    if (parts.length === 0) {
      continue;
    }
    const component = componentFor(name);
    const merged = byComponent.get(component) ?? [];
    merged.push(...parts);
    byComponent.set(component, merged);
  }
  const rows = [];
  for (const [component, parts] of byComponent) {
    rows.push({ component, parts: [...new Set(parts)].sort(compare) });
  }
  return rows.sort((a, b) => compare(a.component, b.component));
}

/** The generated TypeScript module the docs page imports. */
function renderModule(rows) {
  const lines = [
    "/**",
    " * GENERATED FILE - do not edit by hand.",
    " *",
    " * The parts each component names with data-part, read out of",
    " * packages/core/src/primitives/*.ts by apps/docs-tanstack/scripts/parts.mjs. The",
    " * docs' Data attributes page renders this through generate-reference.mjs, and",
    " * docs/REACT-PARITY.md's part table is written by the same run, so the two",
    " * cannot disagree.",
    " *",
    " * Refresh with:  pnpm --filter @ui-kit/docs-tanstack parts",
    " */",
    "",
    "/** The parts one component names, alphabetically. */",
    "export interface PartRow {",
    "  readonly component: string;",
    "  readonly parts: readonly string[];",
    "}",
    "",
    "export const COMPONENT_PARTS: readonly PartRow[] = [",
    ...rows.map(
      (row) =>
        '  { component: "' +
        row.component +
        '", parts: [' +
        row.parts.map((part) => '"' + part + '"').join(", ") +
        "] },",
    ),
    "];",
    "",
  ];
  return lines.join("\n");
}

/** The table docs/REACT-PARITY.md shows, between its markers. */
function renderDocTable(rows) {
  const lines = [
    DOC_BEGIN,
    "<!-- Generated from the data-part markers in packages/core/src/primitives/*.ts by",
    "     apps/docs-tanstack/scripts/parts.mjs. Do not edit this table by hand: the build rewrites it.",
    "     Refresh it with pnpm --filter @ui-kit/docs-tanstack parts. -->",
    "",
    "| Component | Parts |",
    "| --- | --- |",
    ...rows.map(
      (row) =>
        "| `" +
        row.component +
        "` | " +
        row.parts.map((part) => "`" + part + "`").join(", ") +
        " |",
    ),
    DOC_END,
  ];
  return lines.join("\n");
}

/** The doc with its generated block replaced. */
function withDocTable(doc, rows) {
  const start = doc.indexOf(DOC_BEGIN);
  const end = doc.indexOf(DOC_END);
  if (start === -1 || end === -1 || end < start) {
    throw new Error(
      "parts: " +
        docFile +
        " has no " +
        DOC_BEGIN +
        " / " +
        DOC_END +
        " block for the generated table",
    );
  }
  return doc.slice(0, start) + renderDocTable(rows) + doc.slice(end + DOC_END.length);
}

/** Write one file, or report it as already current. */
function write(file, content, label) {
  const current = existsSync(file) ? readFileSync(file, "utf8") : undefined;
  if (current === content) {
    console.log("parts: " + label + " is up to date");
    return;
  }
  writeFileSync(file, content);
  console.log("parts: wrote " + label);
}

const rows = readParts();
const partCount = new Set(rows.flatMap((row) => row.parts)).size;
console.log(
  "parts: " + rows.length + " components name " + partCount + " parts in packages/core/src/primitives",
);

const moduleContent = renderModule(rows);
const docContent = withDocTable(readFileSync(docFile, "utf8"), rows);

if (!checkOnly) {
  write(moduleFile, moduleContent, "apps/docs-tanstack/scripts/parts.generated.ts");
  write(docFile, docContent, "docs/REACT-PARITY.md");
  process.exit(0);
}

const stale = [];
if (!existsSync(moduleFile) || readFileSync(moduleFile, "utf8") !== moduleContent) {
  stale.push("apps/docs-tanstack/scripts/parts.generated.ts");
}
if (readFileSync(docFile, "utf8") !== docContent) {
  stale.push("docs/REACT-PARITY.md");
}
if (stale.length > 0) {
  console.error(
    "parts: stale: " +
      stale.join(", ") +
      " - run pnpm --filter @ui-kit/docs-tanstack parts and commit the result",
  );
  process.exit(1);
}
console.log("parts: the generated table matches the sources");
