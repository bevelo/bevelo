import { existsSync } from "node:fs";
import { join } from "node:path";

/** Extracts the primary runtime path from a string or conditional export map. */
export function extractExportPath(target) {
  if (typeof target === "string") return target;
  if (target === null || typeof target !== "object") return undefined;
  if (typeof target.svelte === "string") return target.svelte;
  if (typeof target.import === "string") return target.import;
  if (target.import !== undefined) {
    const nested = extractExportPath(target.import);
    if (nested !== undefined) return nested;
  }
  if (typeof target.default === "string") return target.default;
  if (target.require !== undefined) {
    return extractExportPath(target.require);
  }
  return undefined;
}

/** Maps a `dist/` or `src/` export target to its workspace source file path. */
export function resolveSourceFromDist(pkgDir, targetPath) {
  if (typeof targetPath !== "string") return undefined;
  if (targetPath.startsWith("./src/")) {
    return join(pkgDir, targetPath);
  }
  if (!targetPath.startsWith("./dist/")) {
    return undefined;
  }
  const rel = targetPath.slice("./dist/".length);
  if (rel.endsWith(".svelte.js")) {
    return join(pkgDir, "src", rel.slice(0, -".svelte.js".length) + ".svelte.ts");
  }
  if (rel.endsWith(".svelte")) {
    return join(pkgDir, "src", rel);
  }
  if (rel.endsWith(".js") || rel.endsWith(".cjs")) {
    const stem = rel.slice(0, rel.endsWith(".cjs") ? -4 : -3);
    for (const ext of [".ts", ".tsx"]) {
      const candidate = join(pkgDir, "src", stem + ext);
      if (existsSync(candidate)) return candidate;
    }
  }
  return undefined;
}

/** Resolves an export entry object or string to its workspace source file path. */
export function resolveSourceForExport(pkgDir, target) {
  if (target !== null && typeof target === "object" && typeof target.dev === "string") {
    return join(pkgDir, target.dev);
  }
  const path = extractExportPath(target);
  return resolveSourceFromDist(pkgDir, path);
}

function walkStrings(value, out) {
  if (typeof value === "string") {
    out.push(value);
  } else if (value !== null && typeof value === "object") {
    for (const [key, nested] of Object.entries(value)) {
      if (key === "dev") continue;
      walkStrings(nested, out);
    }
  }
}

/** Collects every dist file path declared in `main`, `module`, `types`, and `exports`. */
export function collectAllExportFiles(manifest) {
  const out = new Set();
  for (const field of ["main", "module", "types"]) {
    if (typeof manifest[field] === "string") {
      out.add(manifest[field]);
    }
  }
  const files = [];
  walkStrings(manifest.exports ?? {}, files);
  for (const file of files) {
    out.add(file);
  }
  return [...out];
}
