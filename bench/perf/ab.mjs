// Interleaved before/after comparison of single engine cases.
// Usage: node bench/perf/ab.mjs <before-bundle> <after-bundle> <rounds> "<case>" ...
//
// Each measurement runs in its own child process: the bundles install DOM stub
// classes as globals on first use, so two bundles in one process would share
// the first bundle's classes and the second would fail its instanceof checks.
import { execFileSync } from "node:child_process";
import { pathToFileURL, fileURLToPath } from "node:url";
import { resolve } from "node:path";

const self = fileURLToPath(import.meta.url);

if (process.argv[2] === "--one") {
  const [bundle, name] = process.argv.slice(3);
  const mod = await import(pathToFileURL(resolve(bundle)).href);
  const [c] = mod.runMicroEngines({ warmup: 3, samples: 9, only: name });
  if (c === undefined) throw new Error(`${name}: no such case`);
  if (c.checksum !== c.expected) throw new Error(`${name}: replay checksum mismatch`);
  console.log(
    JSON.stringify({
      norm: Math.min(...c.samples) / Math.min(...c.units),
      fastest: Math.min(...c.samples),
      checksum: c.checksum,
    }),
  );
} else {
  const [beforePath, afterPath, roundsArg, ...names] = process.argv.slice(2);
  const rounds = Number(roundsArg);
  const score = (bundle, name) =>
    JSON.parse(execFileSync(process.execPath, [self, "--one", bundle, name], { encoding: "utf8" }));
  for (const name of names) {
    const b = [];
    const a = [];
    for (let r = 0; r < rounds; r += 1) {
      b.push(score(beforePath, name));
      a.push(score(afterPath, name));
    }
    const best = (xs, k) => Math.min(...xs.map((x) => x[k]));
    console.log(
      JSON.stringify({
        name,
        beforeNs: +best(b, "fastest").toFixed(2),
        afterNs: +best(a, "fastest").toFixed(2),
        beforeNorm: +best(b, "norm").toFixed(3),
        afterNorm: +best(a, "norm").toFixed(3),
        speedup: +(best(b, "norm") / best(a, "norm")).toFixed(2),
        sameOutput: b[0].checksum === a[0].checksum,
      }),
    );
  }
}
