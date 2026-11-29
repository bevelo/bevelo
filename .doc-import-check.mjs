// Extracts import statements from mdx code blocks and verifies the names exist
// in the actual package type surface (via tsc declaration of the package index).
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { execSync } from "node:child_process";

const ROOT = "/Users/milo/work/ui-next";
const DOCS = join(ROOT, "apps/docs-tanstack/src/content");

function* walk(dir) {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (p.endsWith(".mdx")) yield p;
  }
}

// collect exportable names per package using tsc-free heuristic: parse index.ts export statements
function packageExports(pkg) {
  const idx = join(ROOT, "packages", pkg, "src", "index.ts");
  try {
    const src = readFileSync(idx, "utf8");
    const names = new Set();
    for (const m of src.matchAll(/export\s+(?:type\s+)?\{([^}]+)\}/gs)) {
      for (const part of m[1].split(",")) {
        const name = part.trim().replace(/^type\s+/, "").split(/\s+as\s+/).pop()?.trim();
        if (name) names.add(name);
      }
    }
    for (const m of src.matchAll(/export\s+(?:const|function|class|interface|type)\s+(\w+)/g)) {
      names.add(m[1]);
    }
    return names;
  } catch {
    return null;
  }
}

const cache = new Map();
function exportsFor(pkg) {
  if (!cache.has(pkg)) cache.set(pkg, packageExports(pkg));
  return cache.get(pkg);
}

const problems = [];
let checked = 0, files = 0;
for (const file of walk(DOCS)) {
  files++;
  const text = readFileSync(file, "utf8");
  // import statements inside the whole file (mdx code blocks and frontmatter imports alike)
  for (const m of text.matchAll(/import\s+(?:type\s+)?\{([^}]+)\}\s+from\s+"(@ui-kit\/[\w-]+)"/gs)) {
    const pkg = m[2].replace("@ui-kit/", "");
    const exp = exportsFor(pkg);
    if (exp === null) { problems.push(`${relative(DOCS, file)}: unknown package ${m[2]}`); continue; }
    for (const part of m[1].split(",")) {
      const raw = part.trim().replace(/^type\s+/, "");
      if (!raw) continue;
      const name = raw.split(/\s+as\s+/)[0].trim();
      checked++;
      if (!exp.has(name)) {
        problems.push(`${relative(DOCS, file)}: '${name}' not exported from ${m[2]}`);
      }
    }
  }
}
console.log(`scanned ${files} files, ${checked} imported names`);
console.log(problems.length === 0 ? "no stale imports" : `${problems.length} problems:`);
for (const p of problems.slice(0, 60)) console.log("  " + p);
