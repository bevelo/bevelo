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

// styles ships CSS; tsc cannot check it.
const SKIP = new Set(["styles"]);

const PEERS = ["react", "react-dom", "@types/react", "@types/react-dom", "vue", "solid-js", "svelte"];

// @bevelo/svelte ships each component as a .svelte file with a generated
// .svelte.d.ts. Importing every subpath only proves the declarations compile, so
// the svelte check also asserts the props are the real interfaces (a wrong type
// is an error, a bindable prop is bindable) with tsc, and runs svelte-check over
// a consumer component that uses `bind:` and an `item` snippet.
const SVELTE_ASSERTIONS = `
import type { Component, ComponentProps } from "svelte";
import { Dialog, Select, Switch, createToaster } from "@bevelo/svelte";
import type { SwitchProps } from "@bevelo/svelte";

export const switchProps: ComponentProps<typeof Switch> = { checked: true, onChange: (next: boolean) => void next };
// @ts-expect-error checked is a boolean
export const wrongType: SwitchProps = { checked: "yes" };
// @ts-expect-error Switch has no such prop
export const unknownProp: SwitchProps = { checkedd: true };
export const bindable: Component<SwitchProps, {}, "checked"> = Switch;
export const dialogOpen: ComponentProps<typeof Dialog>["open"] = true;
export const selectValue: ComponentProps<typeof Select>["value"] = "a";
export const toaster = createToaster();
`;

const SVELTE_CONSUMER = `<script lang="ts">
  import { Dialog, Select, Switch } from "@bevelo/svelte";

  let checked = $state(false);
  let open = $state(false);
  let value = $state<string | string[] | null | undefined>("a");
</script>

<Switch bind:checked label="Wi-Fi" />
<Dialog bind:open label="Settings" />
<Select bind:value label="Fruit" options={[{ value: "a", label: "Apple" }]}>
  {#snippet item(option)}<b>{option.label}</b>{/snippet}
</Select>
`;

const svelteCheck = join(root, "packages", "svelte", "node_modules", ".bin", "svelte-check");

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

const published = readdirSync(join(root, "packages"))
  .filter((dir) => !SKIP.has(dir))
  .map((dir) => ({ dir, path: join(root, "packages", dir) }))
  .filter(({ path }) => existsSync(join(path, "package.json")))
  .map((pkg) => ({ ...pkg, manifest: readJson(join(pkg.path, "package.json")) }))
  .filter(({ manifest }) => !manifest.private && (manifest.publishConfig?.exports ?? manifest.exports));

/** The filtered packages and every workspace package a consumer installs with them. */
function withDependencies(dirs) {
  const wanted = new Set(dirs);
  for (const dir of wanted) {
    const manifest = published.find((pkg) => pkg.dir === dir)?.manifest;
    if (manifest === undefined) throw new Error(`--filter names ${dir}, which is not a published package`);
    for (const { dir: used, manifest: { name } } of published) {
      if (name in { ...manifest.dependencies, ...manifest.peerDependencies }) wanted.add(used);
    }
  }
  return wanted;
}

const needed = filter && withDependencies(filter);
const packages = needed ? published.filter(({ dir }) => needed.has(dir)) : published;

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

function hasTypes(target) {
  return (
    typeof target === "object" &&
    target !== null &&
    Boolean(target.types || target.import?.types || target.require?.types)
  );
}

function hasRequire(target) {
  return typeof target === "object" && target !== null && Boolean(target.require);
}

const failures = [];
const selected = filter ? packages.filter(({ dir }) => filter.includes(dir)) : packages;

for (const { dir, manifest } of selected) {
  const exportEntries = Object.entries(manifest.publishConfig?.exports ?? manifest.exports ?? {});
  const subpaths = exportEntries
    .filter(([, target]) => hasTypes(target))
    .map(([key]) => (key === "." ? manifest.name : `${manifest.name}/${key.slice(2)}`));
  const cjsSubpaths = exportEntries
    .filter(([, target]) => hasRequire(target))
    .map(([key]) => (key === "." ? manifest.name : `${manifest.name}/${key.slice(2)}`));

  const project = join(scratch, `check-${dir}`);
  mkdirSync(project);
  writeFileSync(join(project, "package.json"), JSON.stringify({ name: `check-${dir}`, type: "module", private: true }));
  writeFileSync(
    join(project, "index.ts"),
    subpaths.map((spec, i) => `import * as m${i} from "${spec}";\nexport { m${i} };`).join("\n") +
      "\n" +
      (dir === "svelte" ? SVELTE_ASSERTIONS : ""),
  );
  // A .svelte file only runs through a bundler's Svelte compiler, so a Svelte
  // consumer resolves modules the way its Vite or SvelteKit tsconfig does.
  const options =
    dir === "svelte" ? { ...compilerOptions, module: "esnext", moduleResolution: "bundler" } : compilerOptions;
  writeFileSync(join(project, "tsconfig.json"), JSON.stringify({ compilerOptions: options, files: ["index.ts"] }, null, 2));

  const result = spawnSync(process.execPath, [tsc, "-p", "tsconfig.json"], { cwd: project, encoding: "utf8" });
  let output = `${result.stdout}${result.stderr}`.trim();
  let errors = output.split("\n").filter((line) => line.includes("error TS")).length;
  let ok = result.status === 0;
  if (dir === "svelte") {
    writeFileSync(join(project, "Consumer.svelte"), SVELTE_CONSUMER);
    writeFileSync(
      join(project, "tsconfig.json"),
      JSON.stringify({ compilerOptions: options, files: ["index.ts"], include: ["*.svelte"] }, null, 2),
    );
    const check = spawnSync(svelteCheck, ["--workspace", project, "--tsconfig", "./tsconfig.json", "--threshold", "error"], {
      cwd: project,
      encoding: "utf8",
    });
    if (check.status !== 0) {
      ok = false;
      errors += 1;
      output += `\nsvelte-check:\n${check.stdout}${check.stderr}`;
    }
  }

  let modes = "esm";
  if (cjsSubpaths.length > 0) {
    modes = "esm+cjs";
    for (const [, target] of exportEntries) {
      const reqPath = typeof target === "object" && target !== null
        ? typeof target.require === "string"
          ? target.require
          : target.require?.default
        : undefined;
      if (typeof reqPath === "string" && !existsSync(join(modules, "@bevelo", dir, reqPath))) {
        ok = false;
        errors += 1;
        output += `\n[cjs]: missing ${reqPath} in unpacked tarball`;
      }
    }
    const projectCjs = join(scratch, `check-${dir}-cjs`);
    mkdirSync(projectCjs);
    writeFileSync(
      join(projectCjs, "package.json"),
      JSON.stringify({ name: `check-${dir}-cjs`, type: "commonjs", private: true }),
    );
    writeFileSync(
      join(projectCjs, "index.ts"),
      cjsSubpaths.map((spec, i) => `import * as m${i} from "${spec}";\nexport { m${i} };`).join("\n") + "\n",
    );
    const cjsOptions =
      exportEntries.some(([, t]) => typeof t?.require === "object")
        ? compilerOptions
        : { ...compilerOptions, module: "esnext", moduleResolution: "bundler", customConditions: ["require"] };
    writeFileSync(
      join(projectCjs, "tsconfig.json"),
      JSON.stringify({ compilerOptions: cjsOptions, files: ["index.ts"] }, null, 2),
    );
    const cjsResult = spawnSync(process.execPath, [tsc, "-p", "tsconfig.json"], {
      cwd: projectCjs,
      encoding: "utf8",
    });
    if (cjsResult.status !== 0) {
      const cjsOut = `${cjsResult.stdout}${cjsResult.stderr}`.trim();
      errors += cjsOut.split("\n").filter((line) => line.includes("error TS")).length;
      ok = false;
      output += `\n[cjs]:\n${cjsOut}`;
    }
  }

  if (ok) {
    console.log(`ok   ${manifest.name} (${subpaths.length} subpaths, ${modes})`);
  } else {
    console.log(`FAIL ${manifest.name} (${subpaths.length} subpaths, ${modes}, ${errors} errors)`);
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
