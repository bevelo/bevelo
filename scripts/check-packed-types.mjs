#!/usr/bin/env node
// Type-checks the packages as a consumer installs them: packs every built
// library package, unpacks the tarballs into a scratch node_modules, and runs
// tsc (strict, skipLibCheck off) over one file per package that imports every
// subpath in its publishConfig.exports. A declaration file that only breaks
// after bundling (a value re-emitted as a type, a missing re-export) fails here
// even when the workspace typecheck, which reads src, is green.
//
// Run after `pnpm build:packages`. Needs no network: framework peers are
// symlinked from the workspace.
//
// Usage:
//   node scripts/check-packed-types.mjs
//   node scripts/check-packed-types.mjs --filter core,react
//   node scripts/check-packed-types.mjs --keep   # leave the scratch dir

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const tsc = join(root, "node_modules", "typescript", "bin", "tsc");

// svelte ships .svelte sources and styles ships CSS; tsc cannot check either.
const SKIP = new Set(["svelte", "styles"]);

const PEERS = ["react", "react-dom", "@types/react", "@types/react-dom", "vue", "solid-js", "date-fns"];

function argValue(name) {
  const idx = process.argv.indexOf(name);
  return idx === -1 ? undefined : process.argv[idx + 1];
}

const filter = argValue("--filter")?.split(",").map((s) => s.trim()).filter(Boolean);
const keep = process.argv.includes("--keep");

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function run(cmd, args, cwd) {
  const result = spawnSync(cmd, args, { cwd, encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`${cmd} ${args.join(" ")} failed in ${cwd}\n${result.stdout}${result.stderr}`);
  }
  return result.stdout;
}

const packages = readdirSync(join(root, "packages"))
  .filter((dir) => !SKIP.has(dir))
  .map((dir) => ({ dir, path: join(root, "packages", dir) }))
  .filter(({ path }) => existsSync(join(path, "package.json")))
  .map((pkg) => ({ ...pkg, manifest: readJson(join(pkg.path, "package.json")) }))
  .filter(({ manifest }) => !manifest.private && manifest.publishConfig?.exports);

const missingDist = packages.filter(({ path }) => !existsSync(join(path, "dist")));
if (missingDist.length > 0) {
  console.error(`No dist/ for ${missingDist.map((p) => p.manifest.name).join(", ")}. Run \`pnpm build:packages\` first.`);
  process.exit(1);
}

const scratch = realpathSync(mkdtempSync(join(tmpdir(), "bevelo-packed-types-")));
const tarballs = join(scratch, "tarballs");
const modules = join(scratch, "node_modules");
mkdirSync(tarballs);
mkdirSync(join(modules, "@bevelo"), { recursive: true });

for (const { dir, path, manifest } of packages) {
  const before = new Set(readdirSync(tarballs));
  run("pnpm", ["pack", "--pack-destination", tarballs], path);
  const tarball = readdirSync(tarballs).find((file) => !before.has(file));
  if (!tarball) throw new Error(`pnpm pack wrote no tarball for ${manifest.name}`);
  const target = join(modules, "@bevelo", dir);
  mkdirSync(target);
  run("tar", ["-xzf", join(tarballs, tarball), "-C", target, "--strip-components", "1"], scratch);
}

const requireFrom = packages.map(({ path }) => createRequire(join(path, "package.json")));
for (const peer of PEERS) {
  let found;
  for (const req of requireFrom) {
    try {
      found = dirname(realpathSync(req.resolve(`${peer}/package.json`)));
      break;
    } catch {
      // not a dependency of this package
    }
  }
  if (!found) continue;
  const link = join(modules, peer);
  mkdirSync(dirname(link), { recursive: true });
  symlinkSync(found, link, "dir");
}

const compilerOptions = {
  strict: true,
  skipLibCheck: false,
  noEmit: true,
  module: "nodenext",
  moduleResolution: "nodenext",
  target: "es2022",
  lib: ["es2023", "dom", "dom.iterable"],
  jsx: "react-jsx",
  types: [],
};

const failures = [];
const selected = filter ? packages.filter(({ dir }) => filter.includes(dir)) : packages;

for (const { dir, manifest } of selected) {
  const subpaths = Object.entries(manifest.publishConfig.exports)
    .filter(([, target]) => typeof target === "object" && target.types)
    .map(([key]) => (key === "." ? manifest.name : `${manifest.name}/${key.slice(2)}`));

  const project = join(scratch, `check-${dir}`);
  mkdirSync(project);
  writeFileSync(join(project, "package.json"), JSON.stringify({ name: `check-${dir}`, type: "module", private: true }));
  writeFileSync(
    join(project, "index.ts"),
    subpaths.map((spec, i) => `import * as m${i} from "${spec}";\nexport { m${i} };`).join("\n") + "\n",
  );
  writeFileSync(join(project, "tsconfig.json"), JSON.stringify({ compilerOptions, files: ["index.ts"] }, null, 2));

  const result = spawnSync(process.execPath, [tsc, "-p", "tsconfig.json"], { cwd: project, encoding: "utf8" });
  const output = `${result.stdout}${result.stderr}`.trim();
  const errors = output.split("\n").filter((line) => line.includes("error TS")).length;
  if (result.status === 0) {
    console.log(`ok   ${manifest.name} (${subpaths.length} subpaths)`);
  } else {
    console.log(`FAIL ${manifest.name} (${subpaths.length} subpaths, ${errors} errors)`);
    failures.push({ name: manifest.name, output });
  }
}

for (const { name, output } of failures) {
  console.error(`\n--- ${name} ---\n${output.replaceAll(scratch, "<scratch>")}`);
}

if (keep) console.log(`\nscratch kept at ${scratch}`);
else rmSync(scratch, { recursive: true, force: true });

if (failures.length > 0) {
  console.error(`\n${failures.length} package(s) ship declaration files a strict consumer cannot compile.`);
  process.exit(1);
}
