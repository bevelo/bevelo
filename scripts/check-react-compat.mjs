#!/usr/bin/env node
// The React surface compared with the sibling checkout it must be a drop-in for.
//
// `@bevelo/react/<component>` has to export every value and type the sibling
// package's `<component>` entries export, so a project can change its import
// path and keep compiling. This reads both packages' entry points, follows
// `export *` through local modules, and reports the names only the sibling has.
//
// The sibling checkout is not a dependency of this repository, so the gate is
// opt-in: set `SIBLING_REPO` to its path and it compares; unset, it exits 0.
// `--check` makes a difference fail the command; the default prints the report
// and succeeds, which is how the migration is driven a component batch at a time.
//
//   node scripts/check-react-compat.mjs            # report every subpath
//   node scripts/check-react-compat.mjs accordion  # one or more subpaths
//   node scripts/check-react-compat.mjs --check    # fail on a missing name
//   node scripts/check-react-compat.mjs --summary  # counts only

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const siblingPath = process.env.SIBLING_REPO;
const sibling = siblingPath === undefined ? undefined : resolve(siblingPath);
const check = process.argv.includes("--check");
const summary = process.argv.includes("--summary");
const filters = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));

function resolveModule(fromFile, spec) {
  if (!spec.startsWith(".")) {
    return undefined;
  }
  const base = resolve(dirname(fromFile), spec);
  for (const extension of [".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    if (existsSync(base + extension)) {
      return base + extension;
    }
  }
  return existsSync(base) ? base : undefined;
}

/** Every value and type a module exports, following `export *` from local files. */
function exportsOf(file, seen = new Set()) {
  const values = new Set();
  const types = new Set();
  if (!existsSync(file) || seen.has(file)) {
    return { values, types };
  }
  seen.add(file);
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  for (const statement of source.statements) {
    const exported = (ts.getModifiers(statement) ?? []).some(
      (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
    );
    if (exported) {
      if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (ts.isIdentifier(declaration.name)) {
            values.add(declaration.name.text);
          }
        }
      } else if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) {
        if (statement.name !== undefined) {
          values.add(statement.name.text);
        }
      } else if (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) {
        types.add(statement.name.text);
      }
    }
    if (!ts.isExportDeclaration(statement)) {
      continue;
    }
    const specifier =
      statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)
        ? statement.moduleSpecifier.text
        : undefined;
    if (statement.exportClause && ts.isNamedExports(statement.exportClause)) {
      for (const element of statement.exportClause.elements) {
        if (element.isTypeOnly || statement.isTypeOnly) {
          types.add(element.name.text);
        } else {
          values.add(element.name.text);
        }
      }
    } else if (statement.exportClause === undefined && specifier !== undefined) {
      const target = resolveModule(file, specifier);
      if (target === undefined) {
        continue;
      }
      const inner = exportsOf(target, seen);
      for (const name of inner.values) {
        values.add(name);
      }
      for (const name of inner.types) {
        types.add(name);
      }
    }
  }
  return { values, types };
}

function entry(pkg, dir, subpath) {
  const exported = pkg.exports[subpath];
  if (typeof exported === "string") {
    return join(dir, exported);
  }
  const source = exported?.dev ?? exported?.default ?? exported?.import;
  return typeof source === "string" ? join(dir, source) : undefined;
}

if (sibling === undefined || !existsSync(join(sibling, "packages/react/package.json"))) {
  console.log("react-compat: set SIBLING_REPO to a checkout to compare against; skipping.");
  process.exit(0);
}

const sdkPackage = JSON.parse(readFileSync(join(sibling, "packages/react/package.json"), "utf8"));
const kitPackage = JSON.parse(readFileSync(join(root, "packages/react/package.json"), "utf8"));
const subpaths = Object.keys(sdkPackage.exports).filter(
  (subpath) => subpath !== "." && subpath !== "./package.json",
);
const selected = filters.length === 0
  ? subpaths
  : subpaths.filter((subpath) => filters.includes(subpath.replace(/^\.\//, "")));

const problems = [];
let missingValues = 0;
let missingTypes = 0;

for (const subpath of selected) {
  const sdkFile = entry(sdkPackage, join(sibling, "packages/react"), subpath);
  const kitFile = entry(kitPackage, join(root, "packages/react"), subpath);
  if (kitFile === undefined) {
    problems.push({ subpath, kind: "file", names: [] });
    continue;
  }
  const sdk = exportsOf(sdkFile);
  const kit = exportsOf(kitFile);
  const values = [...sdk.values].filter((name) => !kit.values.has(name));
  const types = [...sdk.types].filter((name) => !kit.types.has(name));
  missingValues += values.length;
  missingTypes += types.length;
  if (values.length > 0 || types.length > 0) {
    problems.push({ subpath, kind: "names", values, types });
  }
}

if (summary) {
  console.log(
    `react-compat: ${selected.length} subpaths, ${missingValues} missing values, ${missingTypes} missing types` +
      (problems.some((problem) => problem.kind === "file") ? ", a missing entry file" : "") +
      ".",
  );
} else {
  for (const problem of problems) {
    if (problem.kind === "file") {
      console.log(problem.subpath + ": no entry file");
      continue;
    }
    console.log("\n" + problem.subpath);
    if (problem.values.length > 0) {
      console.log("  values: " + problem.values.join(", "));
    }
    if (problem.types.length > 0) {
      console.log("  types: " + problem.types.join(", "));
    }
  }
  console.log(
    "\nreact-compat: " +
      selected.length +
      " subpaths, " +
      missingValues +
      " missing values, " +
      missingTypes +
      " missing types.",
  );
}

process.exit(check && problems.length > 0 ? 1 : 0);
