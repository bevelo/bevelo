#!/usr/bin/env node
// Per-package versioning, packed tarball verification, and npm publish runner for the
// public @bevelo/* packages in packages/*. Every package carries its own version; internal
// dependencies are `workspace:^`, which pnpm packs as a caret range on the dependency's
// version at publish time.
//
// Usage:
//   node scripts/release.mjs status [--packages ink,canvas]
//   node scripts/release.mjs version <patch|minor|major|alpha|canary|X.Y.Z> [--packages ink,canvas]
//   node scripts/release.mjs check [--packages ink,canvas]
//   node scripts/release.mjs publish [--packages ink,canvas] [--build] [--tag latest|next|canary]
//                                    [--dry-run] [--provenance] [--otp <code>] [--summary <file>]
//
// `--packages` takes short names (`ink`) or full names (`@bevelo/ink`); without it a command
// covers every public package. `publish` skips any package whose version is already on npm,
// so it publishes exactly the packages whose version was bumped and not yet released.

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectAllExportFiles } from "./lib/package-exports.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packagesDir = join(root, "packages");
const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;
const DEP_SECTIONS = ["dependencies", "peerDependencies", "optionalDependencies"];

function discoverPublicPackages() {
  const found = [];
  for (const dir of readdirSync(packagesDir).sort()) {
    const pkgDir = join(packagesDir, dir);
    const manifestPath = join(pkgDir, "package.json");
    if (!existsSync(manifestPath)) continue;
    const raw = readFileSync(manifestPath, "utf8");
    const manifest = JSON.parse(raw);
    if (manifest.private === true) continue;
    if (manifest.publishConfig?.access !== "public") {
      throw new Error(`${manifest.name} must set publishConfig.access = "public"`);
    }
    if (typeof manifest.version !== "string" || !SEMVER_RE.test(manifest.version)) {
      throw new Error(`Invalid SemVer in ${manifest.name}: ${String(manifest.version)}`);
    }
    found.push({ dir, pkgDir, manifestPath, raw, manifest });
  }
  if (found.length === 0) throw new Error("No public packages found under packages/*");
  return found;
}

/** Internal dependency names of a package, across every dependency section. */
function internalDeps(pkg, known) {
  const names = new Set();
  for (const section of DEP_SECTIONS) {
    for (const name of Object.keys(pkg.manifest[section] ?? {})) {
      if (known.has(name)) names.add(name);
    }
  }
  return [...names].sort();
}

/** The packages named in `--packages`, or all of them when the flag is absent or empty. */
function selectPackages(packages, list) {
  if (list === undefined || list.trim() === "") return packages;
  const fullName = (name) => (name.startsWith("@bevelo/") ? name : `@bevelo/${name}`);
  const wanted = new Set(list.split(",").map((name) => name.trim()).filter(Boolean).map(fullName));
  const known = new Set(packages.map((pkg) => pkg.manifest.name));
  const unknown = [...wanted].filter((name) => !known.has(name));
  if (unknown.length > 0) throw new Error(`Unknown packages: ${unknown.join(", ")}`);
  return packages.filter((pkg) => wanted.has(pkg.manifest.name));
}

function autoDistTag(version) {
  const match = SEMVER_RE.exec(version);
  if (match === null) throw new Error(`Invalid SemVer: ${version}`);
  const pre = match[4];
  if (pre === undefined) return "latest";
  if (pre === "canary" || pre.startsWith("canary.") || pre.includes("-canary")) return "canary";
  return "next";
}

/** Whether a release `version` falls inside the caret range `^base`, as npm reads it. */
function satisfiesCaret(version, base) {
  const a = SEMVER_RE.exec(version);
  const b = SEMVER_RE.exec(base);
  if (a === null || b === null || a[4] !== undefined) return false;
  const [va, vb] = [a.slice(1, 4).map(Number), b.slice(1, 4).map(Number)];
  const pivot = vb[0] !== 0 ? 0 : vb[1] !== 0 ? 1 : 2;
  for (let i = 0; i <= pivot; i += 1) if (va[i] !== vb[i]) return false;
  for (let i = pivot + 1; i < 3; i += 1) if (va[i] !== vb[i]) return va[i] > vb[i];
  return true;
}

function shortGitSha() {
  try {
    return execFileSync("git", ["rev-parse", "--short=7", "HEAD"], { cwd: root, encoding: "utf8" }).trim() || "0";
  } catch {
    return "0";
  }
}

function computeNextVersion(current, target) {
  const parsed = SEMVER_RE.exec(current);
  if (parsed === null) throw new Error(`Invalid current version: ${current}`);
  const major = Number(parsed[1]);
  const minor = Number(parsed[2]);
  const patch = Number(parsed[3]);
  const pre = parsed[4];
  const base = `${major}.${minor}.${patch}`;

  if (target === "patch") return pre === undefined ? `${major}.${minor}.${patch + 1}` : base;
  if (target === "minor") return `${major}.${minor + 1}.0`;
  if (target === "major") return `${major + 1}.0.0`;
  if (target === "alpha") {
    const alphaMatch = pre === undefined ? null : /^alpha\.(\d+)$/.exec(pre);
    if (alphaMatch !== null) return `${base}-alpha.${Number(alphaMatch[1]) + 1}`;
    return `${major}.${minor + 1}.0-alpha.0`;
  }
  if (target === "canary") {
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    return `${base}-canary.${date}.${shortGitSha()}`;
  }
  if (!SEMVER_RE.test(target)) {
    throw new Error(`Invalid version target "${target}" (use patch, minor, major, alpha, canary, or X.Y.Z)`);
  }
  return target;
}

/** Whether `name@version` exists on npm. */
function onNpm(name, version) {
  const check = spawnSync("npm", ["view", `${name}@${version}`, "version"], { encoding: "utf8" });
  return check.status === 0 && check.stdout.trim() === version;
}

function hasDevCondition(value) {
  if (value === null || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(hasDevCondition);
  for (const [key, child] of Object.entries(value)) {
    if (key === "dev" || hasDevCondition(child)) return true;
  }
  return false;
}

function stripDevConditions(value) {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(stripDevConditions);
  const out = {};
  for (const [key, child] of Object.entries(value)) {
    if (key === "dev") continue;
    out[key] = stripDevConditions(child);
  }
  return out;
}

function assertDistFilesPresent(packages) {
  const missing = [];
  for (const pkg of packages) {
    for (const rel of collectAllExportFiles(pkg.manifest)) {
      if (!existsSync(join(pkg.pkgDir, rel))) {
        missing.push(`${pkg.manifest.name}: missing ${rel}`);
      }
    }
  }
  if (missing.length > 0) {
    throw new Error(`Build artifacts missing (run \`pnpm build:packages\` first):\n  ${missing.join("\n  ")}`);
  }
}

function withPublishManifests(packages, fn) {
  const backups = [];
  try {
    for (const pkg of packages) {
      if (pkg.manifest.exports === undefined || !hasDevCondition(pkg.manifest.exports)) continue;
      backups.push({ path: pkg.manifestPath, raw: pkg.raw });
      const next = structuredClone(pkg.manifest);
      next.publishConfig = {
        ...(next.publishConfig ?? {}),
        exports: stripDevConditions(next.exports),
      };
      writeFileSync(pkg.manifestPath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
    }
    return fn();
  } finally {
    for (const backup of backups) {
      writeFileSync(backup.path, backup.raw, "utf8");
    }
  }
}

function sortTopologically(packages) {
  const byName = new Map(packages.map((p) => [p.manifest.name, p]));
  const visited = new Set();
  const visiting = new Set();
  const ordered = [];

  function visit(pkg) {
    if (visited.has(pkg.manifest.name)) return;
    if (visiting.has(pkg.manifest.name)) {
      throw new Error(`Circular dependency involving ${pkg.manifest.name}`);
    }
    visiting.add(pkg.manifest.name);
    const deps = Object.keys(pkg.manifest.dependencies ?? {}).sort();
    for (const dep of deps) {
      const target = byName.get(dep);
      if (target !== undefined) visit(target);
    }
    visiting.delete(pkg.manifest.name);
    visited.add(pkg.manifest.name);
    ordered.push(pkg);
  }

  for (const pkg of packages) visit(pkg);
  return ordered;
}

function readFlagValue(args, flag) {
  const prefix = `${flag}=`;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === flag && i + 1 < args.length) return args[i + 1];
    if (arg.startsWith(prefix)) return arg.slice(prefix.length);
  }
  return undefined;
}

function packTarball(pkgDir, destination) {
  const before = new Set(readdirSync(destination));
  const packRes = spawnSync("pnpm", ["pack", "--pack-destination", destination], {
    cwd: pkgDir,
    encoding: "utf8",
  });
  if (packRes.status !== 0) {
    throw new Error(`pnpm pack failed in ${pkgDir}:\n${packRes.stdout}${packRes.stderr}`);
  }
  const tarball = readdirSync(destination).find((name) => !before.has(name) && name.endsWith(".tgz"));
  if (tarball === undefined) throw new Error(`No tarball written in ${pkgDir}`);
  return join(destination, tarball);
}

function cmdStatus(args) {
  const packages = discoverPublicPackages();
  const chosen = selectPackages(packages, readFlagValue(args, "--packages"));
  for (const pkg of chosen) {
    const { name, version } = pkg.manifest;
    const state = onNpm(name, version) ? "published" : "unpublished";
    console.log(`${name.padEnd(20)} ${version.padEnd(12)} ${state}`);
  }
}

function cmdVersion(args) {
  const target = args.find((arg, i) => !arg.startsWith("-") && !args[i - 1]?.startsWith("--"));
  if (target === undefined) {
    throw new Error("Usage: node scripts/release.mjs version <patch|minor|major|alpha|canary|X.Y.Z> [--packages ink]");
  }
  const packages = discoverPublicPackages();
  const chosen = selectPackages(packages, readFlagValue(args, "--packages"));
  const bumped = new Map();
  for (const pkg of chosen) {
    const next = computeNextVersion(pkg.manifest.version, target);
    const updated = structuredClone(pkg.manifest);
    updated.version = next;
    writeFileSync(pkg.manifestPath, `${JSON.stringify(updated, null, 2)}\n`, "utf8");
    bumped.set(pkg.manifest.name, next);
    console.log(`${pkg.manifest.name} ${pkg.manifest.version} -> ${next} (tag: ${autoDistTag(next)})`);
  }

  const known = new Set(packages.map((pkg) => pkg.manifest.name));
  for (const pkg of packages) {
    if (bumped.has(pkg.manifest.name)) continue;
    for (const dep of internalDeps(pkg, known)) {
      const next = bumped.get(dep);
      const before = packages.find((p) => p.manifest.name === dep)?.manifest.version;
      if (next === undefined || before === undefined || satisfiesCaret(next, before)) continue;
      console.log(`note: ${pkg.manifest.name} takes ${dep} ^${before}, which excludes ${next}; bump ${pkg.dir} too so its next release takes ${next}`);
    }
  }
}

function cmdCheck(args) {
  const packages = discoverPublicPackages();
  const chosen = selectPackages(packages, readFlagValue(args, "--packages"));
  assertDistFilesPresent(chosen);

  const scratch = mkdtempSync(join(tmpdir(), "bevelo-release-check-"));
  try {
    withPublishManifests(chosen, () => {
      for (const pkg of chosen) {
        const tarballPath = packTarball(pkg.pkgDir, scratch);
        const filesRaw = execFileSync("tar", ["-tf", tarballPath], { encoding: "utf8" });
        const packedFiles = new Set(filesRaw.split("\n").map((line) => line.trim()).filter(Boolean));
        const packedManifestRaw = execFileSync("tar", ["-xOzf", tarballPath, "package/package.json"], {
          encoding: "utf8",
        });
        const packed = JSON.parse(packedManifestRaw);

        if (packed.version !== pkg.manifest.version) {
          throw new Error(`${pkg.manifest.name}: packed version ${packed.version} !== ${pkg.manifest.version}`);
        }
        for (const section of DEP_SECTIONS) {
          const deps = packed[section] ?? {};
          for (const [dep, spec] of Object.entries(deps)) {
            if (typeof spec === "string" && spec.startsWith("workspace:")) {
              throw new Error(`${pkg.manifest.name}: unresolved workspace spec in ${section}.${dep}: ${spec}`);
            }
            const local = packages.find((p) => p.manifest.name === dep);
            if (local !== undefined && spec !== `^${local.manifest.version}`) {
              throw new Error(`${pkg.manifest.name}: ${section}.${dep} packs as ${spec}, expected ^${local.manifest.version}`);
            }
          }
        }
        if (hasDevCondition(packed.exports)) {
          throw new Error(`${pkg.manifest.name}: packed exports still expose "dev" condition`);
        }
        for (const rel of collectAllExportFiles(packed)) {
          const archivePath = `package/${rel.replace(/^\.\//, "")}`;
          if (!packedFiles.has(archivePath)) {
            throw new Error(`${pkg.manifest.name}: packed tarball missing ${archivePath}`);
          }
        }
      }
    });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }

  console.log(`release check: ${chosen.length} packages verified (${chosen.map((p) => `${p.dir}@${p.manifest.version}`).join(", ")})`);
}

/** Runs build-packages.mjs for the chosen packages and the internal packages they depend on. */
function buildFor(packages, chosen) {
  const byName = new Map(packages.map((pkg) => [pkg.manifest.name, pkg]));
  const known = new Set(byName.keys());
  const needed = new Set();
  const visit = (pkg) => {
    if (needed.has(pkg.dir)) return;
    needed.add(pkg.dir);
    for (const dep of internalDeps(pkg, known)) visit(byName.get(dep));
  };
  chosen.forEach(visit);
  const res = spawnSync("node", [join(root, "scripts", "build-packages.mjs"), "--filter", [...needed].join(",")], {
    cwd: root,
    stdio: "inherit",
  });
  if (res.error !== undefined) throw res.error;
  if (res.status !== 0) throw new Error(`build-packages failed (exit ${res.status})`);
}

function cmdPublish(args) {
  const dryRun = args.includes("--dry-run");
  const provenance = args.includes("--provenance");
  const requestedTag = readFlagValue(args, "--tag");
  const otp = readFlagValue(args, "--otp");
  const summary = readFlagValue(args, "--summary");

  const packages = discoverPublicPackages();
  const chosen = selectPackages(sortTopologically(packages), readFlagValue(args, "--packages"));
  const pending = chosen.filter((pkg) => {
    if (!onNpm(pkg.manifest.name, pkg.manifest.version)) return true;
    console.log(`skip ${pkg.manifest.name}@${pkg.manifest.version} (already published)`);
    return false;
  });
  if (summary !== undefined) writeFileSync(summary, "", "utf8");
  if (pending.length === 0) {
    console.log("release publish: nothing to publish; bump a version first with `release.mjs version`");
    return;
  }

  const known = new Set(packages.map((pkg) => pkg.manifest.name));
  const going = new Set(pending.map((pkg) => pkg.manifest.name));
  for (const pkg of pending) {
    for (const dep of internalDeps(pkg, known)) {
      const depVersion = packages.find((p) => p.manifest.name === dep).manifest.version;
      if (going.has(dep) || dryRun || onNpm(dep, depVersion)) continue;
      throw new Error(`${pkg.manifest.name} depends on ${dep}@^${depVersion}, which is not on npm; publish ${dep} too`);
    }
  }

  if (!dryRun && process.env.GITHUB_ACTIONS !== "true") {
    const who = spawnSync("npm", ["whoami"], { encoding: "utf8" });
    if (who.status !== 0) throw new Error("not logged in to npm; run `npm login` first");
    console.log(`publishing as npm user ${who.stdout.trim()}`);
  }
  if (args.includes("--build")) buildFor(packages, pending);
  assertDistFilesPresent(pending);

  const scratch = mkdtempSync(join(tmpdir(), "bevelo-release-publish-"));
  const published = [];
  try {
    withPublishManifests(pending, () => {
      for (const pkg of pending) {
        const { name, version } = pkg.manifest;
        const tag = requestedTag === undefined || requestedTag === "" || requestedTag === "auto"
          ? autoDistTag(version)
          : requestedTag;
        const tarballPath = packTarball(pkg.pkgDir, scratch);
        const npmArgs = ["publish", tarballPath, "--access", "public", "--tag", tag];
        if (dryRun) npmArgs.push("--dry-run");
        if (provenance) npmArgs.push("--provenance");
        if (otp !== undefined && otp !== "") npmArgs.push(`--otp=${otp}`);

        console.log(`\n==> ${dryRun ? "[dry-run] " : ""}npm publish ${name}@${version} (${tag})`);
        const res = spawnSync("npm", npmArgs, { cwd: root, stdio: "inherit" });
        if (res.error !== undefined) throw res.error;
        if (res.status !== 0) throw new Error(`npm publish failed for ${name}@${version} (exit ${res.status})`);
        published.push(`${name}@${version}`);
        if (summary !== undefined && !dryRun) writeFileSync(summary, `${published.join("\n")}\n`, "utf8");
      }
    });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }

  console.log(`release publish${dryRun ? " (dry-run)" : ""}: ${published.join(", ")}`);
}

function main() {
  const args = process.argv.slice(2).filter((arg) => arg !== "--");
  const [command, ...rest] = args;
  if (command === "status") {
    cmdStatus(rest);
  } else if (command === "version") {
    cmdVersion(rest);
  } else if (command === "check") {
    cmdCheck(rest);
  } else if (command === "publish") {
    cmdPublish(rest);
  } else {
    throw new Error(`Unknown command "${command ?? ""}". Expected: status | version | check | publish`);
  }
}

try {
  main();
} catch (error) {
  console.error("release:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
