#!/usr/bin/env node
// Marks the files in apps/docs and examples that were adapted from UI SDK.
//
// A file counts as adapted when enough of its substantive lines (40+ chars,
// whitespace-trimmed) also appear in a UI SDK checkout: at least MIN_SHARED
// lines and at least SHARE of its substantive lines. Each adapted file gets a
// one-line header in its format's comment syntax; files already carrying it are
// left alone, so the script is safe to rerun after edits.
//
// Usage:
//   node scripts/mark-derived.mjs --upstream ../ui-sdk-repo           # write headers
//   node scripts/mark-derived.mjs --upstream ../ui-sdk-repo --dry-run # list only

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MARKER = "Adapted from UI SDK (https://github.com/vercel-labs/ui)";
const HEADER_TEXT = `${MARKER}, Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.`;
const DIRS = ["apps/docs", "examples"];
const EXTENSIONS = new Set([".ts", ".tsx", ".js", ".mjs", ".css", ".vue", ".svelte", ".mdx", ".md", ".html"]);
const MIN_SHARED = 5;
const SHARE = 0.2;

function arg(name) {
  const idx = process.argv.indexOf(name);
  return idx === -1 ? undefined : process.argv[idx + 1];
}

const upstream = arg("--upstream");
if (!upstream) {
  console.error("usage: node scripts/mark-derived.mjs --upstream <path to a UI SDK checkout> [--dry-run]");
  process.exit(1);
}
const dryRun = process.argv.includes("--dry-run");

function substantive(text) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length >= 40 && !line.includes(MARKER));
}

function listFiles(cwd, dirs) {
  return execFileSync("git", ["ls-files", "-co", "--exclude-standard", ...dirs], { cwd, encoding: "utf8" })
    .split("\n")
    .filter((file) => file && EXTENSIONS.has(extname(file)) && !/(^|\/)generated\//.test(file));
}

const upstreamRoot = resolve(upstream);
const upstreamLines = new Set();
for (const file of listFiles(upstreamRoot, ["."])) {
  for (const line of substantive(readFileSync(resolve(upstreamRoot, file), "utf8"))) upstreamLines.add(line);
}

function withHeader(file, text) {
  const ext = extname(file);
  if (ext === ".mdx") {
    const frontmatter = text.match(/^---\n[\s\S]*?\n---\n/);
    const head = frontmatter ? frontmatter[0] : "";
    return `${head}\n{/* ${HEADER_TEXT} */}\n${text.slice(head.length)}`;
  }
  if (ext === ".md" || ext === ".html" || ext === ".vue" || ext === ".svelte") return `<!-- ${HEADER_TEXT} -->\n${text}`;
  if (ext === ".css") return `/* ${HEADER_TEXT} */\n${text}`;
  if (text.startsWith("#!")) {
    const newline = text.indexOf("\n");
    return `${text.slice(0, newline + 1)}// ${HEADER_TEXT}\n${text.slice(newline + 1)}`;
  }
  return `// ${HEADER_TEXT}\n${text}`;
}

let marked = 0;
let already = 0;
for (const file of listFiles(root, DIRS)) {
  const path = resolve(root, file);
  const text = readFileSync(path, "utf8");
  const lines = substantive(text);
  const shared = lines.filter((line) => upstreamLines.has(line)).length;
  if (shared < MIN_SHARED || shared < lines.length * SHARE) continue;
  if (text.includes(MARKER)) {
    already += 1;
    continue;
  }
  marked += 1;
  console.log(`${dryRun ? "would mark" : "marked"}  ${file}  (${shared}/${lines.length} lines shared)`);
  if (!dryRun) writeFileSync(path, withHeader(file, text));
}
console.log(`\n${marked} file(s) ${dryRun ? "to mark" : "marked"}, ${already} already marked.`);
