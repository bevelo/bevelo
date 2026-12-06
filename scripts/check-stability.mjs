#!/usr/bin/env node
// The stability gate: every public module says how settled it is.
//
// `@stable` follows semver. `@experimental` may change in any minor release. The tag is one line in
// the module's leading comment, so it sits where a reader already is.
//
// A public module is the target of a `package.json` export. In other packages a public module that
// declares exports must carry a tag or tag each declaration. Stating both tags fails, unless the
// module has no file-level tag and every exported declaration states its own.
//
// @bevelo/core is held to a stricter, derived policy:
// - Public: an export target other than the root barrel, plus the kernel/ modules the root barrel
//   re-exports (the root entry is the kernel's entry point).
// - Internal (everything else): no tag anywhere in the file, and the leading comment says it is
//   internal.
// - @stable: the kernel (primitive, signal, description, id, markup, kernel/*), engines/*, and every
//   other public module a shipped component reaches. "Reaches" means an adapter package imports it,
//   directly or through other core modules.
// - @experimental: the agent surface, and every public module no shipped component reaches.
//
// Run: node scripts/check-stability.mjs [--list] [--fix]
//   --list  prints the expected tag of every core module
//   --fix   rewrites core tags to the policy

import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveSourceForExport } from "./lib/package-exports.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packagesDir = join(root, "packages");
const args = process.argv.slice(2);
const listOnly = args.includes("--list");
const fix = args.includes("--fix");

const ADAPTERS = ["react", "solid", "svelte", "vue", "web"];
const CORE_KERNEL = new Set(["primitive.ts", "signal.ts", "description.ts", "id.ts", "markup.ts"]);
const CORE_AGENT = new Set(["agent.ts"]);

const TAG_LINE = /^[ \t]*(?:\/\/|\*|\/\*\*)?[ \t]*@(stable|experimental)\b/m;
const TAG_LINE_GLOBAL = /^[ \t]*(?:\/\/|\*|\/\*\*)?[ \t]*@(stable|experimental)\b/gm;
const DECLARATION =
  /^(?:export\s+)(?:(?:declare)\s+)?(?:async\s+)?(?:function|const|let|var|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/;

const tagIn = (text) => {
  const match = TAG_LINE.exec(text);
  return match === null ? undefined : "@" + match[1];
};

function walk(dir, accept) {
  const found = [];
  const visit = (current) => {
    for (const entry of readdirSync(current)) {
      const full = join(current, entry);
      if (statSync(full).isDirectory()) {
        if (entry === "node_modules" || entry === "dist" || entry === "test" || entry === "fixtures") continue;
        visit(full);
      } else if (accept(full)) {
        found.push(full);
      }
    }
  };
  visit(dir);
  return found;
}

const isSource = (file) => /\.tsx?$/.test(file) && !/\.(test|spec)\.tsx?$|\.d\.ts$/.test(file);

/** The export targets of a package, as absolute paths. */
function exportTargets(pkgDir) {
  const manifest = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
  const exports = manifest.exports ?? {};
  const values = typeof exports === "string" ? [exports] : Object.values(exports);
  const targets = new Set();
  for (const value of values) {
    const resolved = resolveSourceForExport(pkgDir, value);
    if (resolved !== undefined) targets.add(resolved);
  }
  return targets;
}

/** The exported declarations in a file, with the doc block immediately above each. */
function declarationsIn(text) {
  const rows = text.split("\n");
  const found = [];
  for (let index = 0; index < rows.length; index += 1) {
    const match = DECLARATION.exec(rows[index].trimStart());
    if (match === null) continue;
    let doc = "";
    if (index > 0 && rows[index - 1].trim() === "*/") {
      let open = index - 1;
      while (open >= 0 && !rows[open].trimStart().startsWith("/**")) open -= 1;
      if (open >= 0) doc = rows.slice(open, index).join("\n");
    }
    found.push({ name: match[1], line: index + 1, doc });
  }
  return found;
}

/** The file's leading comment block, line comments or one block comment. */
function leadingBlock(rows) {
  let start = 0;
  while (start < rows.length && rows[start].trim() === "") start += 1;
  if (start >= rows.length) return null;
  const first = rows[start].trimStart();
  if (first.startsWith("/*")) {
    let end = start;
    while (end < rows.length && !rows[end].trimEnd().endsWith("*/")) end += 1;
    return { start, end, kind: "block" };
  }
  if (first.startsWith("//")) {
    let end = start;
    while (end + 1 < rows.length && rows[end + 1].trimStart().startsWith("//")) end += 1;
    return { start, end, kind: "line" };
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// @bevelo/core

const coreDir = join(packagesDir, "core");
const coreSrc = join(coreDir, "src");

function resolveRelative(fromFile, specifier) {
  const base = resolve(dirname(fromFile), specifier.replace(/\.js$/, ""));
  for (const candidate of [base, base + ".ts", base + ".tsx", join(base, "index.ts")]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return undefined;
}

const RELATIVE_IMPORT = /(?:import|export)\s+(?:type\s+)?(?:[^;'"]*?\s+from\s+)?["'](\.{1,2}\/[^"']+)["']/g;
const NAMED_REEXPORT = /export\s+(?:type\s+)?\{([^}]*)\}\s+from\s+["'](\.{1,2}\/[^"']+)["']/g;
const STAR_REEXPORT = /export\s+\*\s+from\s+["'](\.{1,2}\/[^"']+)["']/g;
const CORE_IMPORT = /(?:import|export)\s+(?:type\s+)?(\{[^}]*\}|\*\s+as\s+\w+|\*)?\s*(?:from\s+)?["']@bevelo\/core(\/[^"']+)?["']/g;

const localNames = (list) =>
  list
    .split(",")
    .map((entry) => entry.trim().replace(/^type\s+/, ""))
    .filter(Boolean)
    .map((entry) => entry.split(/\s+as\s+/).pop().trim());

/** Which core module each name of the root barrel comes from. */
function rootBarrel() {
  const file = join(coreSrc, "index.ts");
  const text = readFileSync(file, "utf8");
  const byName = new Map();
  const starModules = new Set();
  for (const match of text.matchAll(NAMED_REEXPORT)) {
    const target = resolveRelative(file, match[2]);
    if (target === undefined) continue;
    for (const name of localNames(match[1])) byName.set(name, target);
  }
  for (const match of text.matchAll(STAR_REEXPORT)) {
    const target = resolveRelative(file, match[1]);
    if (target !== undefined) starModules.add(target);
  }
  return { file, byName, starModules };
}

/** The core modules the adapter packages import, followed through core's own imports. */
function reachedByComponents(subpathTargets, barrel) {
  const manifest = JSON.parse(readFileSync(join(coreDir, "package.json"), "utf8"));
  const seeds = new Set();
  for (const adapter of ADAPTERS) {
    const src = join(packagesDir, adapter, "src");
    if (!existsSync(src)) continue;
    for (const file of walk(src, (f) => /\.(tsx?|vue|svelte)$/.test(f))) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(CORE_IMPORT)) {
        const subpath = match[2];
        if (subpath !== undefined) {
          const target = manifest.exports["." + subpath];
          const resolved = resolveSourceForExport(coreDir, target);
          if (resolved !== undefined) seeds.add(resolved);
          continue;
        }
        const clause = match[1] ?? "";
        if (!clause.startsWith("{")) {
          seeds.add(barrel.file);
          continue;
        }
        for (const name of localNames(clause.slice(1, -1))) {
          const owner = barrel.byName.get(name);
          if (owner !== undefined) seeds.add(owner);
          else for (const star of barrel.starModules) seeds.add(star);
        }
      }
    }
  }
  const reached = new Set();
  const queue = [...seeds];
  while (queue.length > 0) {
    const file = queue.pop();
    if (reached.has(file)) continue;
    reached.add(file);
    for (const match of readFileSync(file, "utf8").matchAll(RELATIVE_IMPORT)) {
      const target = resolveRelative(file, match[1]);
      if (target !== undefined && !reached.has(target)) queue.push(target);
    }
  }
  return reached;
}

/** A directory barrel counts as reached when any module of its domain is. */
function isReached(file, reached) {
  if (!file.endsWith("/index.ts")) return reached.has(file);
  const domain = dirname(file) + "/";
  return [...reached].some((other) => other.startsWith(domain));
}

/** The tag each core module must carry: "@stable", "@experimental", or "internal". */
function corePolicy() {
  const targets = exportTargets(coreDir);
  const barrel = rootBarrel();
  targets.delete(barrel.file);
  const fromRoot = new Set([...barrel.byName.values(), ...barrel.starModules]);
  const reached = reachedByComponents(targets, barrel);
  const expected = new Map();
  for (const file of walk(coreSrc, isSource)) {
    if (file === barrel.file) continue;
    const path = relative(coreSrc, file);
    const kernel = CORE_KERNEL.has(path) || path.startsWith("kernel/");
    const isPublic = targets.has(file) || (path.startsWith("kernel/") && fromRoot.has(file));
    let tag;
    if (!isPublic) tag = "internal";
    else if (CORE_AGENT.has(path)) tag = "@experimental";
    else if (kernel || path.startsWith("engines/")) tag = "@stable";
    else tag = isReached(file, reached) ? "@stable" : "@experimental";
    expected.set(file, tag);
  }
  return expected;
}

/** Removes every stability tag line, plus the prose that continued it on the following lines. */
function stripTags(text) {
  const rows = text.split("\n");
  const out = [];
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    if (!TAG_LINE.test(row)) {
      out.push(row);
      continue;
    }
    const lineComment = row.trimStart().startsWith("//");
    // Continuation prose: following comment lines with text, until a blank comment line.
    while (index + 1 < rows.length) {
      const next = rows[index + 1].trim();
      const content = lineComment ? (next.startsWith("//") ? next.slice(2).trim() : null) : next.startsWith("*") && !next.startsWith("*/") ? next.slice(1).trim() : null;
      if (content === null || content === "" || content.startsWith("@")) break;
      index += 1;
    }
    // Drop the blank comment line that separated the tag from the paragraph above.
    const previous = out.at(-1)?.trim();
    if (previous === "//" || previous === "*") out.pop();
  }
  let result = out.join("\n");
  // A doc block left with nothing in it.
  result = result.replace(/^[ \t]*\/\*\*\s*\n(?:[ \t]*\*[ \t]*\n)*[ \t]*\*\/[ \t]*\n/gm, "");
  return result;
}

const INTERNAL_NOTE = "Internal module: not a public subpath.";

function leadingText(text) {
  const rows = text.split("\n");
  const block = leadingBlock(rows);
  return block === null ? "" : rows.slice(block.start, block.end + 1).join("\n");
}

function insertTag(text, tag) {
  const rows = text.split("\n");
  const block = leadingBlock(rows);
  if (block === null) return "// " + tag + "\n\n" + text;
  if (block.kind === "block") {
    rows.splice(block.end, 0, " *", " * " + tag);
    return rows.join("\n");
  }
  rows.splice(block.end + 1, 0, "//", "// " + tag);
  return rows.join("\n");
}

function checkCore(failures, counts) {
  const expected = corePolicy();
  if (listOnly) {
    for (const [file, tag] of [...expected].sort()) console.log(tag.padEnd(14) + relative(root, file));
    process.exit(0);
  }
  for (const [file, want] of expected) {
    const path = relative(root, file);
    let text = readFileSync(file, "utf8");
    const tags = new Set([...text.matchAll(TAG_LINE_GLOBAL)].map((match) => "@" + match[1]));
    const leading = leadingText(text);
    counts[want === "internal" ? "internal" : want === "@stable" ? "stable" : "experimental"] += 1;

    if (fix) {
      const stripped = stripTags(text);
      let next = stripped;
      if (want !== "internal") next = insertTag(stripped, want);
      else if (!/\binternal\b/i.test(leadingText(stripped))) next = insertTag(stripped, INTERNAL_NOTE);
      if (next !== text) {
        writeFileSync(file, next);
        counts.fixed += 1;
        text = next;
      }
      continue;
    }

    if (want === "internal") {
      if (tags.size > 0) failures.push(path + ": internal module (no public subpath) carries " + [...tags].join(" and "));
      if (!/\binternal\b/i.test(leading)) failures.push(path + ": internal module; its leading comment must say it is internal");
      continue;
    }
    const fileTag = tagIn(leading);
    if (tags.size !== 1 || fileTag !== want) {
      failures.push(path + ": expected a single " + want + " line in the leading comment, found " + (tags.size === 0 ? "none" : [...tags].join(" and ") + (fileTag === undefined ? " outside it" : "")));
    }
    if (/becomes\s+@?stable/i.test(text)) failures.push(path + ": the tag is one line; drop the \"becomes stable when\" prose");
  }
}

// ---------------------------------------------------------------------------------------------
// Other packages

function checkPackage(pkg, failures) {
  const pkgDir = join(packagesDir, pkg);
  if (!existsSync(join(pkgDir, "package.json")) || !existsSync(join(pkgDir, "src"))) return;
  for (const file of exportTargets(pkgDir)) {
    if (!isSource(file) || !existsSync(file)) continue;
    const path = relative(root, file);
    const text = readFileSync(file, "utf8");
    const declarations = declarationsIn(text);
    if (declarations.length === 0) continue;
    const first = declarations[0];
    const headEnd = first.line - 1 - (first.doc === "" ? 0 : first.doc.split("\n").length);
    const fileTag = tagIn(text.split("\n").slice(0, headEnd).join("\n"));
    const declarationTags = declarations.map((d) => tagIn(d.doc));
    const tags = new Set([fileTag, ...declarationTags].filter(Boolean));
    // A module with no file-level tag may mix tags when every exported declaration
    // states its own, so a settled function and a new one can share a module.
    const taggedPerDeclaration = fileTag === undefined && declarationTags.every(Boolean);
    if (tags.size === 0) {
      failures.push(path + ": untagged public module");
    } else if (tags.size > 1 && !taggedPerDeclaration) {
      const untagged = declarations.filter((d, i) => declarationTags[i] === undefined).map((d) => d.name);
      failures.push(
        path +
          ": states both @stable and @experimental" +
          (fileTag === undefined ? "; untagged declarations: " + untagged.join(", ") : " with a file-level tag"),
      );
    }
  }
}

const failures = [];
const counts = { stable: 0, experimental: 0, internal: 0, fixed: 0 };
checkCore(failures, counts);
for (const pkg of readdirSync(packagesDir).sort()) if (pkg !== "core") checkPackage(pkg, failures);

const summary =
  `${counts.stable} stable, ${counts.experimental} experimental, ${counts.internal} internal core modules` +
  (counts.fixed > 0 ? `, ${counts.fixed} files rewritten` : "");

if (fix || failures.length === 0) {
  console.log("stability: " + (fix ? "fixed" : "ok") + " (" + summary + ")");
  process.exit(0);
}
console.error("stability: " + failures.length + " problem(s)");
for (const failure of failures) console.error("  " + failure);
console.error("\nSee the policy at the top of scripts/check-stability.mjs. --fix rewrites core tags to it.");
process.exit(1);
