#!/usr/bin/env node
// Guards the type boundaries already cleaned: `as never` erases the value's real
// type at the exact place a proper interface should be doing the work. The scan is
// syntactic, so comments and strings do not count.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const protectedDirs = ["packages/core/src", "packages/react/src", "packages/solid/src", "packages/vue/src", "packages/query/src", "packages/testing/src", "packages/svelte/src", "packages/web/src"];

function filesIn(dir) {
  const full = join(root, dir);
  const out = [];
  for (const entry of readdirSync(full, { withFileTypes: true })) {
    const path = join(full, entry.name);
    if (entry.isDirectory()) out.push(...filesIn(relative(root, path)));
    else if (/\.tsx?$/.test(entry.name)) out.push(path);
  }
  return out;
}

const problems = [];
for (const dir of protectedDirs) {
  for (const file of filesIn(dir)) {
    const text = readFileSync(file, "utf8");
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = (node) => {
      if (ts.isAsExpression(node) && node.type.kind === ts.SyntaxKind.NeverKeyword) {
        const at = source.getLineAndCharacterOfPosition(node.getStart(source));
        problems.push(`${relative(root, file)}:${at.line + 1}:${at.character + 1}`);
      }
      node.forEachChild(visit);
    };
    visit(source);
  }
}

if (problems.length > 0) {
  console.error("type escapes: `as never` is not allowed in protected package sources:");
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
console.log("type escapes: clean");
