#!/usr/bin/env node
// Generates src/generated/reference/core-exports.json: every export of
// @bevelo/core with its JSDoc signature, grouped by source layer, plus the
// docs entry each package.json subpath maps to. It runs at build time so the
// pages stay synchronous.

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const here = dirname(fileURLToPath(import.meta.url));
const appDir = join(here, "..");
const repoDir = join(appDir, "..", "..");
const core = join(repoDir, "packages", "core");
const coreSource = join(core, "src");
const contentDocs = join(appDir, "src", "content", "docs");
const outDir = join(appDir, "src", "generated", "reference");

const options = {
  strict: true,
  noEmit: true,
  skipLibCheck: true,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  allowImportingTsExtensions: true,
};

const file = join(coreSource, "index.ts");
const program = ts.createProgram([file], options);
const checker = program.getTypeChecker();
const source = program.getSourceFile(file);
if (!source) {
  throw new Error(`No such file: ${file}`);
}

// The folder under src/ that declares an export, like `components`, `lists`
// (foundation/lists) or `kernel` for the root modules.
function layerOf(declaration) {
  if (!declaration) {
    return "kernel";
  }
  const from = relative(coreSource, declaration.getSourceFile().fileName).replaceAll("\\", "/");
  const [top, second] = from.split("/");
  if (top === "components") {
    return "components";
  }
  if (top === "foundation") {
    return from.split("/").length > 2 ? (second ?? "foundation") : "foundation";
  }
  if (top === "engines") {
    return "engines";
  }
  return "kernel";
}

function membersOf(symbol) {
  const type = checker.getDeclaredTypeOfSymbol(symbol);
  if (type.isUnion() || type.getCallSignatures().length || !(type.flags & ts.TypeFlags.Object)) {
    return [];
  }
  return checker
    .getPropertiesOfType(type)
    .filter((property) => !property.getJsDocTags(checker).some((tag) => tag.name === "internal"))
    .map((property) => {
      const optional = property.flags & ts.SymbolFlags.Optional;
      const declared = checker.typeToString(checker.getTypeOfSymbol(property), undefined, ts.TypeFormatFlags.NoTruncation);
      return {
        name: `${property.name}${optional ? "?" : ""}`,
        type: optional ? declared.replace(/ \| undefined$/, "").replace(/^\((\(.*=>.*)\)$/, "$1") : declared,
        text: ts.displayPartsToString(property.getDocumentationComment(checker)).replace(/\s+/g, " ").trim(),
      };
    });
}

function callSignature(name, symbol) {
  const [signature] = checker.getSignaturesOfType(checker.getTypeOfSymbol(symbol), ts.SignatureKind.Call);
  if (!signature) {
    return name;
  }
  const parameters = signature.parameters.map((parameter) => {
    const declaration = parameter.valueDeclaration;
    const optional = declaration?.questionToken || declaration?.initializer;
    const paramName = declaration && !ts.isIdentifier(declaration.name) ? "options" : parameter.name;
    return `${declaration?.dotDotDotToken ? "..." : ""}${paramName}${optional ? "?" : ""}`;
  });
  return `${name}(${parameters.join(", ")})`;
}

function typeSignature(name, declaration) {
  const parameters =
    declaration && (ts.isTypeAliasDeclaration(declaration) || ts.isInterfaceDeclaration(declaration))
      ? declaration.typeParameters?.map((parameter) => parameter.name.text)
      : undefined;
  return `type ${name}${parameters?.length ? `<${parameters.join(", ")}>` : ""}`;
}

const exports = checker
  .getExportsOfModule(checker.getSymbolAtLocation(source))
  .map((symbol) => {
    const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
    const declaration = target.declarations?.[0];
    const isType = !(target.flags & ts.SymbolFlags.Value);
    return {
      name: symbol.name,
      layer: layerOf(declaration),
      signature: isType ? typeSignature(symbol.name, declaration) : callSignature(symbol.name, target),
      text: ts.displayPartsToString(target.getDocumentationComment(checker)).replace(/\s+/g, " ").trim(),
      type: isType,
      experimental: target.getJsDocTags(checker).some((tag) => tag.name === "experimental"),
      members: isType ? membersOf(target) : [],
    };
  })
  .sort((a, b) => Number(a.type) - Number(b.type) || a.name.localeCompare(b.name));

// --- package.json subpaths -> docs pages -----------------------------------

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      yield* walk(path);
    } else if (name.endsWith(".mdx")) {
      yield path;
    }
  }
}

// Every docs page slug, shared (/docs/core/...) and framework (/docs/react/...).
// index.mdx is the folder's own page.
const pages = [...walk(contentDocs)].map((path) => {
  const slug =
    "/docs/" + relative(contentDocs, path).replaceAll("\\", "/").replace(/\.mdx$/, "");
  return slug.endsWith("/index") ? slug.slice(0, -"/index".length) : slug;
});
const pageSet = new Set(pages);

// Subpath names whose docs page is not named after them.
const aliases = {
  a11y: "/docs/guides/accessibility",
  agent: "/docs/agents",
  attaching: "/docs/core/compose-behaviors",
};

// A subpath name to the page that documents it: a framework component page
// first, then a shared page whose last segment matches, then core/reference.
function docHref(name) {
  if (!name) {
    return pageSet.has("/docs/core/reference") ? "/docs/core/reference" : undefined;
  }
  if (aliases[name] && pageSet.has(aliases[name])) {
    return aliases[name];
  }
  const candidates = [
    `/docs/react/components/${name}`,
    `/docs/react/hooks/${name}`,
    `/docs/core/${name}`,
    `/docs/core/behaviors/${name}`,
    `/docs/core/kernel/${name}`,
    `/docs/agents/${name}`,
    `/docs/guides/${name}`,
  ];
  for (const href of candidates) {
    if (pageSet.has(href)) {
      return href;
    }
  }
  // Nested subpaths (foundation/color) document under their leaf name.
  const leaf = name.split("/").pop();
  if (leaf && leaf !== name) {
    return docHref(leaf);
  }
  // Last resort: any page ending in the name.
  return pages.find((href) => href.endsWith(`/${name}`));
}

function valueExports(file) {
  const resolved = join(core, file);
  if (!existsSync(resolved)) {
    return [];
  }
  const sub = ts.createProgram([resolved], { noEmit: true, skipLibCheck: true, allowImportingTsExtensions: true });
  const subChecker = sub.getTypeChecker();
  const subSource = sub.getSourceFile(resolved);
  if (!subSource) {
    return [];
  }
  return subChecker
    .getExportsOfModule(subChecker.getSymbolAtLocation(subSource))
    .filter((symbol) => {
      const target = symbol.flags & ts.SymbolFlags.Alias ? subChecker.getAliasedSymbol(symbol) : symbol;
      return target.flags & ts.SymbolFlags.Value;
    })
    .map((symbol) => symbol.name);
}

// An export is either a source path or a condition map whose "dev" entry is the source.
function sourceOf(target) {
  return typeof target === "string" ? target : target.dev;
}

const pkg = JSON.parse(readFileSync(join(core, "package.json"), "utf8"));
const entries = Object.keys(pkg.exports)
  .filter((key) => !key.includes("internal") && !key.includes("renderer"))
  .map((key) => {
    const name = key === "." ? "" : key.slice(2);
    const href = docHref(name);
    return {
      entry: `@bevelo/core${name ? `/${name}` : ""}`,
      page: href ? href.replace(/^\/docs\//, "").split("/").pop() : undefined,
      href,
      names: href ? [] : valueExports(sourceOf(pkg.exports[key])),
    };
  });

// The layers with the most exports, for the API page's section order.
const layers = [...new Set(exports.map((entry) => entry.layer))].sort(
  (a, b) => exports.filter((e) => e.layer === b).length - exports.filter((e) => e.layer === a).length,
);

mkdirSync(outDir, { recursive: true });
writeFileSync(
  join(outDir, "core-exports.json"),
  JSON.stringify({ exports, entries, layers }, null, 2) + "\n",
);
console.log(`core-exports: ${exports.length} exports, ${entries.length} entries, layers: ${layers.join(", ")}`);
