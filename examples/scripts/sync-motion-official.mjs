import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const motionRoot = process.env.MOTION_REPO === undefined ? resolve(repoRoot, "../motion") : resolve(process.env.MOTION_REPO);
const source = join(motionRoot, "dev/react/src/examples");
const destination = join(repoRoot, "examples/experiments/compat/official");
const registry = join(repoRoot, "examples/experiments/compat/official.ts");

function categoryOf(id) {
  if (id.startsWith("_") || id.startsWith("Benchmark-") || id.startsWith("layout-stress-") || id.startsWith("animate-stress-")) return "Internal";
  if (id.startsWith("AnimatePresence-")) return "Presence";
  if (id.startsWith("Animation-")) return "Animation";
  if (id.startsWith("Drag-") || id.startsWith("drag-") || id.startsWith("_drag")) return "Drag";
  if (id.startsWith("Layout-") || id.startsWith("layout-")) return "Layout";
  if (id.startsWith("Shared-layout-")) return "Shared layout";
  if (id.startsWith("Events-")) return "Gestures";
  if (id.startsWith("SVG-")) return "SVG";
  if (id.startsWith("use") || id.startsWith("use-")) return "Hooks";
  if (id.startsWith("MotionConfig-") || id.startsWith("LazyMotion-") || id.startsWith("Pinch-")) return "Features";
  if (id.startsWith("scroll-") || id.startsWith("Scroll-")) return "Scroll";
  if (id.startsWith("transition-")) return "Transitions";
  return "Other";
}

function compatSource(text) {
  return "// @ts-nocheck -- Upstream runtime fixture; compat APIs are typechecked in their own packages.\n" + text
    .replaceAll('"framer-motion/dom"', '"@bevelo/react/compat"')
    .replaceAll("'framer-motion/dom'", "'@bevelo/react/compat'")
    .replaceAll('"framer-motion"', '"@bevelo/react/compat"')
    .replaceAll("'framer-motion'", "'@bevelo/react/compat'")
    .replaceAll('"motion"', '"@bevelo/react/compat"')
    .replaceAll("'motion'", "'@bevelo/react/compat'")
    .replaceAll('"motion-dom"', '"@bevelo/motion"')
    .replaceAll("'motion-dom'", "'@bevelo/motion'")
    .replaceAll('"motion-utils"', '"@bevelo/motion"')
    .replaceAll("'motion-utils'", "'@bevelo/motion'")
    .replaceAll('"motion/react"', '"@bevelo/react/compat"')
    .replaceAll("'motion/react'", "'@bevelo/react/compat'")
    .replace("import { Box, motion }", "import { type Box, motion }")
    .replace("import { CSSProperties, motion }", "import { type CSSProperties, motion }")
    .replace("    Transition,\n", "    type Transition,\n")
    .replace("import { CSSProperties, useState }", "import { type CSSProperties, useState }");
}

const files = (await readdir(source)).filter((file) => file.endsWith(".tsx")).sort((a, b) => a.localeCompare(b));
await rm(destination, { recursive: true, force: true });
await mkdir(destination, { recursive: true });

const entries = [];
for (const file of files) {
  const id = file.slice(0, -4);
  const sourceFile = join(source, file);
  const text = await readFile(sourceFile, "utf8");
  await writeFile(join(destination, file), compatSource(text));
  entries.push({
    id,
    file,
    category: categoryOf(id),
    component: `App${entries.length}`,
    ...(file === "Benchmark-cold-start-gsap.tsx" ? { dependency: "gsap + @gsap/react（ui-next 未安装）" } : {}),
  });
}
await cp(join(source, "shared-layout-reparenting.css"), join(destination, "shared-layout-reparenting.css"), { force: true });
await mkdir(join(destination, "inc"), { recursive: true });
for (const file of await readdir(join(source, "inc"))) {
  if (!file.endsWith(".ts")) continue;
  const text = await readFile(join(source, "inc", file), "utf8");
  await writeFile(join(destination, "inc", file), compatSource(text));
}

const imports = entries.filter((entry) => entry.dependency === undefined).map((entry) => `const ${entry.component} = lazy(() => import("./official/${entry.id}").then((module) => ({ default: module.App })));`).join("\n");
const rows = entries.map((entry) => `  { id: ${JSON.stringify(entry.id)}, category: ${JSON.stringify(entry.category)}, Component: ${entry.dependency === undefined ? entry.component : `() => createElement(ExternalDependency, { id: "official-${entry.id}", name: ${JSON.stringify(entry.dependency)} })` }${entry.dependency === undefined ? "" : `, dependency: ${JSON.stringify(entry.dependency)}`} },`).join("\n");
const body = `import { createElement, lazy } from "react";
import type { Experiment } from "../types";
import { OfficialFrame, ExternalDependency } from "./official-boundary";
${imports}

export interface OfficialEntry {
  readonly id: string;
  readonly category: string;
  readonly Component: Experiment["Component"];
  readonly dependency?: string;
}

export const OFFICIAL_ENTRIES: readonly OfficialEntry[] = [
${rows}
];

export const EXPERIMENTS: readonly Experiment[] = OFFICIAL_ENTRIES.map(({ id, category, Component, dependency }) => ({
  id: "official-" + id,
  group: "compat",
  title: id,
  blurb: "Motion 官方原样示例 · " + category + "。",
  tryThis: ["与 motion/dev/react/src/examples 中同名示例直接比较"],
  uses: ["Motion official source", category],
  Component: dependency === undefined
    ? () => createElement(OfficialFrame, { id: "official-" + id, component: Component })
    : () => createElement(ExternalDependency, { id: "official-" + id, name: dependency }),
  official: true,
  category,
  sourceFile: id + ".tsx",
  ...(dependency === undefined ? {} : { dependency }),
}));
`;
await writeFile(registry, body);
await writeFile(join(destination, "manifest.json"), JSON.stringify({ count: entries.length, source, entries: entries.map(({ id, category, dependency }) => ({ id, category, ...(dependency === undefined ? {} : { dependency }) })) }, null, 2) + "\n");
console.log(`Synced ${entries.length} Motion official examples to ${destination}`);
