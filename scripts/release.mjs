#!/usr/bin/env node
// Lockstep versioning, packed tarball verification, and npm publish runner for all
// public @bevelo/* packages in packages/*.
//
// Usage:
//   node scripts/release.mjs version <patch|minor|major|alpha|canary|X.Y.Z>
//   node scripts/release.mjs version --verify-tag vX.Y.Z
//   node scripts/release.mjs check
//   node scripts/release.mjs publish [--tag latest|next|canary] [--dry-run] [--provenance] [--packages canvas,runtime]

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectAllExportFiles } from "./lib/package-exports.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packagesDir = join(root, "packages");
const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

function discoverPublicPackages() {
  const found = [];
  for (const dir of readdirSync(packagesDir).sort()) {
    const pkgDir = join(packagesDir, dir);
    const manifestPath = join(pkgDir, "package.json");
    if (!existsSync(manifestPath)) continue;
    const raw = readFileSync(manifestPath, "utf8");
    const manifest = JSON.parse(raw);
    if (manifest.private === true) continue;
    found.push({ dir, pkgDir, manifestPath, raw, manifest });
  }
  if (found.length === 0) throw new Error("No public packages found under packages/*");
  return found;
}

function assertLockstep(packages) {
  const first = packages[0];
  const version = first.manifest.version;
  if (typeof version !== "string" || !SEMVER_RE.test(version)) {
    throw new Error(`Invalid SemVer in ${first.manifest.name}: ${String(version)}`);
  }
  for (const pkg of packages) {
    if (pkg.manifest.publishConfig?.access !== "public") {
      throw new Error(`${pkg.manifest.name} must set publishConfig.access = "public"`);
    }
    if (pkg.manifest.version !== version) {
      throw new Error(
        `Version mismatch: ${pkg.manifest.name} is ${pkg.manifest.version}, expected ${version} (from ${first.manifest.name})`,
      );
    }
  }
  return version;
}

function autoDistTag(version) {
  const match = SEMVER_RE.exec(version);
  if (match === null) throw new Error(`Invalid SemVer: ${version}`);
  const pre = match[4];
  if (pre === undefined) return "latest";
  if (pre === "canary" || pre.startsWith("canary.") || pre.includes("-canary")) return "canary";
  return "next";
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

  if (target === "patch") return `${major}.${minor}.${patch + 1}`;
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

function cmdVersion(args) {
  const verifyAt = args.indexOf("--verify-tag");
  const packages = discoverPublicPackages();
  const current = assertLockstep(packages);

  if (verifyAt !== -1) {
    const tag = args[verifyAt + 1];
    if (tag === undefined || tag === "") throw new Error("--verify-tag requires a tag argument like v0.1.0");
    const expected = tag.startsWith("v") ? tag.slice(1) : tag;
    if (!SEMVER_RE.test(expected)) throw new Error(`Invalid SemVer in tag "${tag}"`);
    if (current !== expected) {
      throw new Error(`Tag "${tag}" expects package version ${expected}, found ${current}`);
    }
    console.log(`release version: ${packages.length} packages match tag ${tag} (${current})`);
    return;
  }

  const target = args.find((a) => !a.startsWith("-"));
  if (target === undefined) {
    throw new Error("Usage: node scripts/release.mjs version <patch|minor|major|alpha|canary|X.Y.Z>");
  }
  const next = computeNextVersion(current, target);
  for (const pkg of packages) {
    const updated = structuredClone(pkg.manifest);
    updated.version = next;
    writeFileSync(pkg.manifestPath, `${JSON.stringify(updated, null, 2)}\n`, "utf8");
  }
  console.log(`release version: updated ${packages.length} packages ${current} -> ${next} (tag: ${autoDistTag(next)})`);
}

function cmdCheck() {
  const packages = discoverPublicPackages();
  const version = assertLockstep(packages);
  assertDistFilesPresent(packages);

  const scratch = mkdtempSync(join(tmpdir(), "bevelo-release-check-"));
  try {
    withPublishManifests(packages, () => {
      for (const pkg of packages) {
        const before = new Set(readdirSync(scratch));
        const packRes = spawnSync("pnpm", ["pack", "--pack-destination", scratch], {
          cwd: pkg.pkgDir,
          encoding: "utf8",
        });
        if (packRes.status !== 0) {
          throw new Error(`pnpm pack failed for ${pkg.manifest.name}:\n${packRes.stdout}${packRes.stderr}`);
        }
        const tarball = readdirSync(scratch).find((name) => !before.has(name) && name.endsWith(".tgz"));
        if (tarball === undefined) throw new Error(`No tarball written for ${pkg.manifest.name}`);
        const tarballPath = join(scratch, tarball);

        const filesRaw = execFileSync("tar", ["-tf", tarballPath], { encoding: "utf8" });
        const packedFiles = new Set(filesRaw.split("\n").map((line) => line.trim()).filter(Boolean));
        const packedManifestRaw = execFileSync("tar", ["-xOzf", tarballPath, "package/package.json"], {
          encoding: "utf8",
        });
        const packed = JSON.parse(packedManifestRaw);

        if (packed.version !== version) {
          throw new Error(`${pkg.manifest.name}: packed version ${packed.version} !== ${version}`);
        }
        for (const section of ["dependencies", "peerDependencies", "optionalDependencies"]) {
          const deps = packed[section] ?? {};
          for (const [dep, spec] of Object.entries(deps)) {
            if (typeof spec === "string" && spec.startsWith("workspace:")) {
              throw new Error(`${pkg.manifest.name}: unresolved workspace spec in ${section}.${dep}: ${spec}`);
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

  console.log(`release check: ${packages.length} packages verified at v${version} (tag: ${autoDistTag(version)})`);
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

function cmdPublish(args) {
  const dryRun = args.includes("--dry-run");
  const provenance = args.includes("--provenance");
  const requestedTag = readFlagValue(args, "--tag");
  const otp = readFlagValue(args, "--otp");

  const packages = discoverPublicPackages();
  const version = assertLockstep(packages);
  assertDistFilesPresent(packages);
  const ordered = selectPackages(sortTopologically(packages), readFlagValue(args, "--packages"), version, dryRun);

  const tag = requestedTag === undefined || requestedTag === "" || requestedTag === "auto"
    ? autoDistTag(version)
    : requestedTag;

  const scratch = mkdtempSync(join(tmpdir(), "bevelo-release-publish-"));
  let published = 0;
  let skipped = 0;
  try {
    withPublishManifests(packages, () => {
      for (const pkg of ordered) {
        if (!dryRun) {
          const check = spawnSync("npm", ["view", `${pkg.manifest.name}@${version}`, "version"], {
            encoding: "utf8",
          });
          if (check.status === 0 && check.stdout.trim() === version) {
            console.log(`skip ${pkg.manifest.name}@${version} (already published)`);
            skipped += 1;
            continue;
          }
        }
        const tarballPath = packTarball(pkg.pkgDir, scratch);
        const npmArgs = ["publish", tarballPath, "--access", "public", "--tag", tag];
        if (dryRun) npmArgs.push("--dry-run");
        if (provenance) npmArgs.push("--provenance");
        if (otp !== undefined && otp !== "") npmArgs.push(`--otp=${otp}`);

        console.log(`\n==> ${dryRun ? "[dry-run] " : ""}npm publish ${pkg.manifest.name}@${version} (${tag})`);
        const res = spawnSync("npm", npmArgs, { cwd: root, stdio: "inherit" });
        if (res.error !== undefined) throw res.error;
        if (res.status !== 0) {
          throw new Error(`npm publish failed for ${pkg.manifest.name}@${version} (exit ${res.status})`);
        }
        published += 1;
      }
    });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }

  console.log(
    `release publish${dryRun ? " (dry-run)" : ""}: ${published} published, ${skipped} skipped at v${version} (tag: ${tag})`,
  );
}

/**
 * The packages named in `--packages` (short names such as `canvas` or full `@bevelo/canvas`), or all
 * of them. A chosen package's @bevelo dependencies must be chosen too or already on npm at this
 * version, so nothing published depends on a version that does not exist.
 */
function selectPackages(ordered, list, version, dryRun) {
  if (list === undefined || list.trim() === "") return ordered;
  const fullName = (name) => (name.startsWith("@bevelo/") ? name : `@bevelo/${name}`);
  const wanted = new Set(list.split(",").map((name) => name.trim()).filter(Boolean).map(fullName));
  const known = new Set(ordered.map((pkg) => pkg.manifest.name));
  const unknown = [...wanted].filter((name) => !known.has(name));
  if (unknown.length > 0) throw new Error(`Unknown packages: ${unknown.join(", ")}`);
  const chosen = ordered.filter((pkg) => wanted.has(pkg.manifest.name));
  for (const pkg of chosen) {
    const deps = { ...pkg.manifest.dependencies, ...pkg.manifest.peerDependencies };
    for (const dep of Object.keys(deps).filter((name) => known.has(name) && !wanted.has(name))) {
      if (dryRun) continue;
      const check = spawnSync("npm", ["view", `${dep}@${version}`, "version"], { encoding: "utf8" });
      if (check.status !== 0 || check.stdout.trim() !== version) {
        throw new Error(`${pkg.manifest.name} depends on ${dep}@${version}, which is not on npm; add ${dep} to --packages`);
      }
    }
  }
  console.log(`publishing only: ${chosen.map((pkg) => pkg.manifest.name).join(", ")}`);
  return chosen;
}

function main() {
  const args = process.argv.slice(2).filter((arg) => arg !== "--");
  const [command, ...rest] = args;
  if (command === "version") {
    cmdVersion(rest);
  } else if (command === "check") {
    cmdCheck();
  } else if (command === "publish") {
    cmdPublish(rest);
  } else {
    throw new Error(`Unknown command "${command ?? ""}". Expected: version | check | publish`);
  }
}

try {
  main();
} catch (error) {
  console.error("release:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
