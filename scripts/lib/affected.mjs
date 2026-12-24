// Which CI jobs a set of changed files needs, and whether those jobs passed.
//
// The graph's nodes are the workspaces plus two parts of the repository no
// manifest describes: `e2e`, and `examples/experiments`, the experiment gallery.
// The gallery is its own node because it is the only example code that uses some
// packages (canvas, ink), and the only page that opens it is `?experiments`,
// which scripts/check-examples.mjs drives. A package used only there does not
// need the suites that drive the example fixtures.
//
// Edges come from the manifests and from the sources: solid's tests import the
// examples and bench/perf aliases package sources, and neither manifest says so.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";

const GALLERY = "examples/experiments";
const EXAMPLES = "examples";
const E2E = "e2e";

/** Every job a plan can select. `source` has the repository-wide checks, so it always runs. */
export const JOBS = ["source", "packages", "playground", "tests", "docs", "e2e-engines", "e2e-conformance", "e2e-docs"];

/** Packages whose suites are slow enough to need a runner; every other suite shares one. */
const TEST_SHARDS = [["react"], ["solid"], ["svelte", "vue"]];

/** Files no job but `source` reads. */
const PROSE = /^(?:docs\/.*|LICENSES\/.*|LICENSE|NOTICE|(?!CHANGELOG\.md$)[^/]+\.md)$/u;

const MANIFEST = /^(?:(?:packages|apps|bench)\/[^/]+|examples)\/package\.json$/u;
const SOURCE = /\.(?:[cm]?[jt]sx?|vue|svelte|css)$|(?:^|\/)tsconfig[^/]*\.json$/u;
const IMPORT = /(?:\bfrom|\bimport|\bimport\(|\brequire\()\s*["'](@bevelo\/[^"']+)["']/gu;
const RELATIVE = /["'`]((?:\.\.?\/)+[^"'`\n$]+)["'`]/gu;
const FROM_ROOT = /["'`]((?:packages|apps|examples|bench|e2e)\/[^"'`\n$]+)["'`]/gu;

/** The graph node that owns a file, or undefined for a file outside every node. */
function ownerOf(nodes, file) {
  if (file.startsWith(GALLERY + "/") || /^examples\/[^/]+\.test\.tsx$/u.test(file)) return GALLERY;
  const parts = file.split("/");
  const dir = parts[0] === EXAMPLES || parts[0] === E2E ? parts[0] : parts.slice(0, 2).join("/");
  return nodes.has(dir) && file !== dir ? dir : undefined;
}

/**
 * Reads the graph: node directory to its package name, scripts and the nodes it uses.
 * `read` returns a tracked file's text, so a test can hand in a repository of its own.
 */
export function buildGraph(files, read) {
  const nodes = new Map([[E2E, { scripts: {}, uses: new Set() }]]);
  const byName = new Map();
  const declared = new Map();
  for (const file of files.filter((path) => MANIFEST.test(path))) {
    const manifest = JSON.parse(read(file));
    const dir = posix.dirname(file);
    nodes.set(dir, { name: manifest.name, scripts: manifest.scripts ?? {}, uses: new Set() });
    byName.set(manifest.name, dir);
    declared.set(dir, Object.keys({ ...manifest.dependencies, ...manifest.devDependencies, ...manifest.peerDependencies }));
  }
  if (nodes.has(EXAMPLES)) nodes.set(GALLERY, { scripts: {}, uses: new Set([EXAMPLES]) });

  for (const file of files) {
    const owner = ownerOf(nodes, file);
    if (owner === undefined || !SOURCE.test(file)) continue;
    const { uses } = nodes.get(owner);
    const text = read(file);
    const use = (target) => {
      if (target !== undefined && target !== owner) uses.add(target);
    };
    for (const [, specifier] of text.matchAll(IMPORT)) {
      const [scope, name, subpath = ""] = specifier.split("/");
      const dir = byName.get(`${scope}/${name}`);
      use(dir === EXAMPLES && subpath.startsWith("experiments") ? GALLERY : dir);
    }
    const paths = [
      ...[...text.matchAll(RELATIVE)].map(([, path]) => posix.join(posix.dirname(file), path)),
      ...[...text.matchAll(FROM_ROOT)].map(([, path]) => path),
    ];
    // Reading another workspace's manifest resolves a dependency, and a changed
    // dependency changes the lockfile, which already selects everything.
    for (const path of paths) if (!path.endsWith("/package.json")) use(ownerOf(nodes, path));
  }

  for (const [dir, names] of declared) {
    for (const target of names.map((name) => byName.get(name)).filter((node) => node !== undefined)) {
      const galleryOnly = dir === EXAMPLES && nodes.get(GALLERY).uses.has(target) && !nodes.get(EXAMPLES).uses.has(target);
      if (!galleryOnly) nodes.get(dir).uses.add(target);
    }
  }
  return nodes;
}

/** The graph of the checkout at `root`. */
export function repositoryGraph(root) {
  const listed = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--deduplicate"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 });
  return buildGraph(listed.split("\0").filter(Boolean), (file) => {
    try {
      return readFileSync(join(root, file), "utf8");
    } catch (error) {
      if (error.code === "ENOENT") return "";
      throw error;
    }
  });
}

/** `start` and everything reachable from it, never entering `without`. */
function reach(start, next, without) {
  const seen = new Set();
  const queue = [...start];
  while (queue.length > 0) {
    const node = queue.pop();
    if (seen.has(node) || node === without) continue;
    seen.add(node);
    queue.push(...next(node));
  }
  return seen;
}

/** The nodes the changed files belong to; every node when a file could affect any of them. */
function changedNodes(nodes, files) {
  const changed = new Set();
  for (const file of files) {
    if (PROSE.test(file)) continue;
    // The docs site publishes the changelog as a page.
    const owner = file === "CHANGELOG.md" ? "apps/docs" : ownerOf(nodes, file);
    if (owner === undefined) return { changed: new Set(nodes.keys()), because: file };
    changed.add(owner);
  }
  return { changed };
}

/** The plan for a list of changed files, or for the whole repository when `files` is undefined. */
export function plan(nodes, files) {
  const { changed, because } = files === undefined ? { changed: new Set(nodes.keys()), because: "a full run" } : changedNodes(nodes, files);
  const users = (node) => [...nodes].filter(([, { uses }]) => uses.has(node)).map(([dir]) => dir);
  const affected = reach(changed, users);
  // What the browser suites can see: they open every page but the gallery.
  const inSuites = reach(changed, users, GALLERY);

  const has = (dir, script) => nodes.get(dir).scripts[script] !== undefined;
  const short = (dir) => dir.replace("packages/", "");
  const packages = [...affected].filter((dir) => dir.startsWith("packages/")).sort();
  const packed = packages.filter((dir) => has(dir, "build"));
  const built = [...reach(packed, (dir) => [...nodes.get(dir).uses].filter((used) => used.startsWith("packages/")))].filter((dir) => has(dir, "build"));

  const examples = affected.has(EXAMPLES) || affected.has(GALLERY);
  const suites = packages.filter((dir) => has(dir, "test")).map(short);
  const named = TEST_SHARDS.map((shard) => shard.filter((name) => suites.includes(name))).filter((shard) => shard.length > 0);
  const others = suites.filter((name) => !TEST_SHARDS.flat().includes(name));
  const tests = named.map((shard) => ({ name: shard.join(" and "), coverage: shard.join(","), examples: false }));
  if (others.length > 0 || examples) tests.push({ name: "others", coverage: others.join(","), examples });

  const typecheck = [...affected].map((dir) => (dir === GALLERY ? EXAMPLES : dir)).filter((dir) => has(dir, "typecheck"));
  const needed = {
    source: true,
    packages: packed.length > 0,
    playground: affected.has("apps/playground"),
    tests: tests.length > 0,
    docs: affected.has("apps/docs"),
    "e2e-engines": inSuites.has("apps/playground") || inSuites.has(E2E),
    "e2e-conformance": inSuites.has("apps/playground") || inSuites.has(E2E),
    "e2e-docs": affected.has("apps/docs") || inSuites.has(E2E),
  };
  return {
    because,
    affected: [...affected].sort(),
    selected: JOBS.filter((job) => needed[job]),
    typecheck: [...new Set(typecheck)].sort().map((dir) => `--filter ${nodes.get(dir).name}`).join(" "),
    build: built.map(short).sort().join(","),
    packed: packed.map(short).join(","),
    fixtures: inSuites.has("apps/playground"),
    tests,
  };
}

/**
 * Why the jobs in a GitHub `needs` context do not add up to a pass; empty when they do.
 * A skipped job passes only when the plan left it out. `complete` also requires every
 * selected job to be in `needs`, so a job nobody waits for cannot go unnoticed.
 */
export function problems(needs, complete) {
  const { plan: planned, ...jobs } = needs;
  if (planned?.result !== "success") return [`plan: ${planned?.result ?? "missing"}`];
  const selected = JSON.parse(planned.outputs.selected);
  const found = Object.entries(jobs)
    .filter(([job, { result }]) => result !== "success" && (result !== "skipped" || selected.includes(job) || !JOBS.includes(job)))
    .map(([job, { result }]) => `${job}: ${result}`);
  const missing = complete ? selected.filter((job) => jobs[job] === undefined).map((job) => `${job}: selected, but not in needs`) : [];
  return [...found, ...missing];
}
