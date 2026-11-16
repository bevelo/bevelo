#!/usr/bin/env node
// The stability gate: every public export says how settled it is.
//
// A kit with a foundation layer holds two kinds of export — the ones a host may rely on across minor
// releases, and the ones still being designed. Without a stated answer every consumer guesses, and the
// guess is "stable, I will build on it". The reference kit's convention is the one that works:
// `@stable` follows semver, `@experimental` may change in any minor release, and the tag sits where the
// reader already is.
//
// Where the tag goes, and why not only per export: a file in this repo opens with a paragraph
// explaining what it is for, so the stability of the module belongs in that paragraph. A module that
// genuinely needs two answers can still tag its declarations, and the check accepts that — but a file
// may not state both without saying which is which, because that is the case a reader cannot resolve.
//
// Run: node scripts/check-stability.mjs [--list] [--fix] [--skip <substring>]

import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const packagesDir = join(root, "packages");

const TAGS = ["@stable", "@experimental"];
const SKIP_DIRS = new Set(["node_modules", "dist", "test", "tests", "fixtures", "__fixtures__"]);
const args = process.argv.slice(2);
const listOnly = args.includes("--list");
const fix = args.includes("--fix");
const skipIndex = args.indexOf("--skip");
const skip = skipIndex >= 0 ? args[skipIndex + 1] : undefined;

const TAG_LINE = /^[ \t]*(?:\/\/|\*|\/\*\*)?[ \t]*@(stable|experimental)\b/m;

/** The tag the text states, as a token at the start of a comment line rather than as prose. */
const tagIn = (text) => {
  const match = TAG_LINE.exec(text);
  return match === null || match[1] === undefined ? undefined : "@" + match[1];
};

/** Every TypeScript source file in a package, minus tests and fixtures. */
function sources(dir) {
  const found = [];
  const walk = (current) => {
    for (const entry of readdirSync(current)) {
      const full = join(current, entry);
      if (statSync(full).isDirectory()) {
        if (SKIP_DIRS.has(entry)) continue;
        walk(full);
        continue;
      }
      if (!full.endsWith(".ts") && !full.endsWith(".tsx")) continue;
      if (full.endsWith(".test.ts") || full.endsWith(".test.tsx") || full.endsWith(".d.ts")) continue;
      found.push(full);
    }
  };
  walk(dir);
  return found;
}

const DECLARATION =
  /^(?:export\s+)(?:(?:declare)\s+)?(?:async\s+)?(?:function|const|let|var|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/;

/** The exported declarations in a file, with the doc block immediately above each. */
function declarationsIn(text) {
  const rows = text.split("\n");
  const found = [];
  for (let index = 0; index < rows.length; index += 1) {
    const match = DECLARATION.exec(rows[index].trimStart());
    if (match === null) continue;
    let cursor = index - 1;
    let doc = "";
    if (cursor >= 0 && rows[cursor].trim() === "*/") {
      let open = cursor;
      while (open >= 0 && rows[open].trimStart().indexOf("/**") !== 0) open -= 1;
      if (open >= 0) doc = rows.slice(open, cursor + 1).join("\n");
    }
    found.push({ name: match[1], line: index + 1, doc });
  }
  return found;
}

/**
 * The file's leading comment block: what a module says about itself before it declares anything.
 *
 * Both comment styles are accepted, because this repo uses line comments for most modules and a doc
 * comment when the module opens with a public type.
 */
function leadingBlock(rows) {
  let start = 0;
  while (start < rows.length && rows[start].trim() === "") start += 1;
  if (start >= rows.length) return null;
  const first = rows[start].trimStart();
  if (first.indexOf("/**") === 0) {
    let end = start;
    while (end < rows.length && rows[end].trimEnd().slice(-2) !== "*/") end += 1;
    return { start, end, kind: "doc" };
  }
  if (first.indexOf("//") === 0 || first.indexOf("/*") === 0) {
    let end = start;
    while (end + 1 < rows.length) {
      const next = rows[end + 1].trim();
      if (next === "" || next.indexOf("//") === 0 || next.indexOf("*") === 0) {
        end += 1;
        continue;
      }
      break;
    }
    // Trailing blank comment lines are not part of the paragraph.
    while (end > start && rows[end].trim() === "") end -= 1;
    return { start, end, kind: "line" };
  }
  return null;
}

/** Puts the tag into the file's leading block, keeping the paragraph readable. */
function insertTag(text, tag) {
  const rows = text.split("\n");
  const block = leadingBlock(rows);
  const experimental = tag === "@experimental";
  const sentence = experimental
    ? "// " + tag + " — the shape may change in any minor release; it becomes @stable when a component ships on it."
    : "// " + tag + " — follows semver.";
  if (block === null) {
    return ["/**", " * " + tag, " */"].join("\n") + "\n" + text;
  }
  if (block.kind === "doc") {
    rows.splice(block.end, 0, " *", " * " + tag);
    return rows.join("\n");
  }
  rows.splice(block.end + 1, 0, "//", sentence);
  return rows.join("\n");
}

const failures = [];
const counts = { stable: 0, experimental: 0, untagged: 0, files: 0, fixed: 0 };

for (const pkg of readdirSync(packagesDir)) {
  const src = join(packagesDir, pkg, "src");
  let stat;
  try {
    stat = statSync(src);
  } catch {
    continue;
  }
  if (!stat.isDirectory()) continue;
  // The engine packages were born experimental and stay that way until a component ships on them.
  const experimentalPackage = pkg === "motion" || pkg === "dnd" || pkg === "runtime";
  for (const file of sources(src)) {
    const relativePath = relative(root, file);
    if (skip !== undefined && relativePath.includes(skip)) continue;
    counts.files += 1;
    let text = readFileSync(file, "utf8");
    const declarations = declarationsIn(text);
    if (declarations.length === 0) continue;

    const firstDeclarationLine = declarations[0].line;
    const head = text.split("\n").slice(0, firstDeclarationLine - 1).join("\n");
    const fileTag = tagIn(head);
    const perDeclaration = declarations.map((declaration) => tagIn(declaration.doc));
    const anyTagged = fileTag !== undefined || perDeclaration.some((tag) => tag !== undefined);

    if (!anyTagged) {
      counts.untagged += declarations.length;
      if (!fix) {
        failures.push({ kind: "untagged", file: relativePath, names: declarations.map((d) => d.name) });
        continue;
      }
      const isFoundation = relativePath.indexOf("/foundation/") >= 0;
      const tag = isFoundation || experimentalPackage ? "@experimental" : "@stable";
      writeFileSync(file, insertTag(text, tag));
      counts.fixed += 1;
      counts[tag === "@stable" ? "stable" : "experimental"] += declarations.length;
      continue;
    }

    const tags = new Set([
      ...(fileTag === undefined ? [] : [fileTag]),
      ...perDeclaration.filter((tag) => tag !== undefined),
    ]);
    if (tags.size > 1) {
      failures.push({ kind: "mixed", file: relativePath });
      continue;
    }
    const chosen = [...tags][0] ?? "@stable";
    counts[chosen === "@stable" ? "stable" : "experimental"] += declarations.length;
  }
}

const summary =
  String(counts.files) +
  " files, " +
  String(counts.stable) +
  " stable declarations, " +
  String(counts.experimental) +
  " experimental ones" +
  (counts.fixed > 0 ? ", " + String(counts.fixed) + " files tagged" : "");

if (failures.length === 0) {
  console.log("stability: every public export states its stability (" + summary + ")");
  process.exit(0);
}

if (listOnly) {
  console.log("stability: " + String(counts.untagged) + " untagged declarations, " + String(failures.length) + " files needing a tag");
  process.exit(0);
}

console.error("stability: " + String(failures.length) + " problem(s)");
for (const failure of failures.slice(0, 40)) {
  if (failure.kind === "mixed") {
    console.error("  " + failure.file + ": states both @stable and @experimental");
  } else {
    console.error("  " + failure.file + ": untagged " + failure.names.join(", "));
  }
}
if (failures.length > 40) console.error("  ... and " + String(failures.length - 40) + " more files");
console.error(
  "\nEvery public export carries @stable (follows semver) or @experimental (may change in any minor)." +
    "\nNew foundation blocks start @experimental; they become @stable when a component ships on them." +
    "\nRun with --fix to tag the rest at the module level.",
);
process.exit(1);
