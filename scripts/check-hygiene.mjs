#!/usr/bin/env node
// Fails when tracked text files carry development history instead of describing
// the code: plan and ticket ids, section references into design documents,
// notes about earlier passes or retired layers, local paths, the old id prefix.
// Comments and docs say what the code does now; history lives in git.
//
// Usage:
//   node scripts/check-hygiene.mjs            # report and fail on any hit
//   node scripts/check-hygiene.mjs --count    # per-directory counts only

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// Names of private projects and tools never belong in this repository, but the gate
// cannot list them without leaking them. A clone that knows such names keeps them in
// .git/info/hygiene-private (one per line, never committed); the rule runs only there.
function privateTermsPattern() {
  let gitDir;
  try {
    gitDir = execFileSync("git", ["rev-parse", "--git-common-dir"], { cwd: root, encoding: "utf8" }).trim();
  } catch {
    return undefined;
  }
  const file = resolve(root, gitDir, "info", "hygiene-private");
  if (!existsSync(file)) return undefined;
  const terms = readFileSync(file, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"))
    .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return terms.length === 0 ? undefined : new RegExp(terms.join("|"), "i");
}

const RULES = [
  { name: "plan or ticket id", pattern: /\bplan [A-Z]?\d|\bW\d+-\d+\b|\bticket\b/i },
  { name: "design-doc section", pattern: /§\s?\d|\bdesign doc(ument)?\b|\bspec(ification)? (doc|id|§)|\bSPEC-/i },
  { name: "phase or pass history", pattern: /\bphase \d|\b(first|second|third|previous|earlier|last) (audit |)pass\b|\baudit\b|\bhad drifted\b|\bearlier draft\b/i },
  { name: "retired layer", pattern: /\blegacy\b|\bretire[ds]?\b|\bretirement\b|\bstrict[- ]migration\b|\bmigration matrix\b/i },
  { name: "older name or alias note", pattern: /\b(older|old|former|previous) name\b|\balias(ed)? for\b|\bkept for (compat|back)/i },
  { name: "upstream reference", pattern: /\breference kit\b|\bthe reference('s)?\b|\bui-sdk\b|\bUI SDK\b|@ui-sdk\//i },
  { name: "local path", pattern: /\/Users\/[a-z]/ },
  { name: "old id prefix", pattern: /["'`]ui-kit-|\bui-kit-[a-z]/ },
];
const privateTerms = privateTermsPattern();
if (privateTerms !== undefined) RULES.push({ name: "private context", pattern: privateTerms });

// Files that are allowed to name the upstream project: attribution only.
const ATTRIBUTION = new Set(["README.md", "NOTICE", "LICENSES/UI-SDK-Apache-2.0.txt", "apps/docs/LICENSE", "examples/LICENSE", "CHANGELOG.md", "scripts/mark-derived.mjs", "e2e/conformance/README.md", "e2e/conformance/DIFFERENCES.md"]);

// The per-file header scripts/mark-derived.mjs writes into adapted files.
const DERIVED_HEADER = "Adapted from UI SDK (https://github.com/vercel-labs/ui)";

const SKIP = [
  /^pnpm-lock\.yaml$/,
  /(^|\/)generated\//,
  /\.(png|jpg|jpeg|gif|webp|ico|woff2?|ttf|otf)$/,
  /^scripts\/check-hygiene\.mjs$/,
  /^LICENSES\//,
];

const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], { cwd: root, encoding: "utf8" })
  .split("\n")
  .filter(Boolean)
  .filter((file) => !SKIP.some((rule) => rule.test(file)));

const hits = [];
for (const file of files) {
  let text;
  try {
    text = readFileSync(resolve(root, file), "utf8");
  } catch {
    continue;
  }
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    for (const rule of RULES) {
      if (rule.name === "upstream reference" && (ATTRIBUTION.has(file) || lines[i].includes(DERIVED_HEADER))) continue;
      if (rule.pattern.test(lines[i])) {
        hits.push({ file, line: i + 1, rule: rule.name, text: lines[i].trim().slice(0, 140) });
      }
    }
  }
}

if (process.argv.includes("--count")) {
  const byDir = new Map();
  for (const hit of hits) {
    const key = hit.file.split("/").slice(0, 2).join("/");
    byDir.set(key, (byDir.get(key) ?? 0) + 1);
  }
  for (const [dir, count] of [...byDir].sort((a, b) => b[1] - a[1])) console.log(`${String(count).padStart(5)}  ${dir}`);
  console.log(`${String(hits.length).padStart(5)}  total`);
  process.exit(0);
}

for (const hit of hits) console.log(`${hit.file}:${hit.line}  [${hit.rule}]  ${hit.text}`);
if (hits.length > 0) {
  console.error(`\n${hits.length} line(s) describe development history instead of the code. Rewrite them to say what the code does now.`);
  process.exit(1);
}
console.log("hygiene: clean");
