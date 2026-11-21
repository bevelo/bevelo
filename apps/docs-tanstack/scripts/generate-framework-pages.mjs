// Generates each framework's component pages from the shared ones:
//
//   src/content-src/components/<name>.mdx   (the authored source)
//     -> src/content/docs/<framework>/components/<name>.mdx   (one per framework)
//
// A framework page is the same prose with its own examples: every
// <Example id="<component>-<variant>" /> marker becomes
// <ComponentExample name="<component>/<variant>" /> when the framework's
// examples tree has that variant, and the marker's section is dropped when it
// does not - a Vue page simply has no React-only example, the way the
// reference's per-framework pages work.
//
// A framework page is derived, not authored: it is a pure function of the
// shared page, the registry's captions and the framework's example files, so
// every run rewrites it (only when the bytes differ). Per-framework prose that
// outgrows the shared page belongs in the shared page or in a hand-kept
// exception list here, not in an edit the next run would drop.
//
// Run by hand after editing src/content-src/components, or before a docs
// build: `node scripts/generate-framework-pages.mjs`. Safe to run repeatedly.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const appDir = join(here, "..");
const docsDir = join(appDir, "src", "content", "docs");
const sharedDir = join(appDir, "src", "content-src", "components");
const examplesRoot = join(appDir, "..", "..", "examples", "components");

const registry = JSON.parse(readFileSync(join(appDir, "src", "generated", "registry.json"), "utf8"));

// Page section -> the directory under examples/components that holds its
// example files. "web-components" pages read the web adapter's "web" tree.
const frameworks = [
  ["react", "react"],
  ["vue", "vue"],
  ["svelte", "svelte"],
  ["solid", "solid"],
  ["web-components", "web"],
];

/** The variants a framework has example files for, by file name. */
function variantsOf(component, frameworkDir) {
  const directory = join(examplesRoot, component, frameworkDir);
  if (!existsSync(directory)) {
    return new Set();
  }
  return new Set(
    readdirSync(directory)
      .filter((file) => !file.startsWith("."))
      .map((file) => file.replace(/\.[^.]+$/, "")),
  );
}

const exampleMarker = /<Example\s+id="([^"]+)"\s*\/>/;

/**
 * One shared page's body rewritten for one framework: markers whose variant
 * the framework ports become <ComponentExample>; a marker whose variant it
 * does not port takes its "###" heading with it, so no empty section stays.
 */
function pageFor(component, frameworkDir, source, docs) {
  const variants = variantsOf(component, frameworkDir);
  const examples = new Map((docs?.examples ?? []).map((example) => [example.id, example]));
  // A framework with no examples for the component at all loses the whole
  // Examples section, heading included: an empty "## Examples" reads as a
  // bug, not as an honest absence.
  let body = source;
  if (variants.size === 0) {
    body = body.replace(/## Examples\n[^]*?(?=\n## |\s*$)/, "");
  }
  const lines = body.split("\n");
  const out = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? "";
    // A dropped section can leave a heading flush against the previous
    // element; MDX wants the blank line back.
    if (line.startsWith("## ") && out.length > 0 && (out[out.length - 1] ?? "").trim() !== "") {
      out.push("");
    }
    const marker = exampleMarker.exec(line);
    if (marker === null) {
      out.push(line);
      continue;
    }
    const example = examples.get(marker[1]);
    const variant = example === undefined ? undefined : marker[1].slice(component.length + 1);
    if (example !== undefined && variant !== undefined && variants.has(variant)) {
      const caption =
        example.description === ""
          ? ""
          : `\n  caption={${JSON.stringify(example.description)}}`;
      out.push(`<ComponentExample name=${JSON.stringify(component + "/" + variant)}` + caption + " />");
      continue;
    }
    // Unported: drop the marker and the "###" heading that introduced it. A
    // marker with no heading (an authored page embedding an example in prose)
    // drops alone; popping the previous line would eat real content.
    let heading = out.length - 1;
    while (heading >= 0 && (out[heading] ?? "").trim() === "") {
      heading--;
    }
    if (heading >= 0 && (out[heading] ?? "").startsWith("### ")) {
      out.length = heading;
    }
    while (out.length > 0 && (out[out.length - 1] ?? "").trim() === "") {
      out.pop();
    }
    out.push("");
    // Skip the blank line that followed the marker.
    while (index + 1 < lines.length && (lines[index + 1] ?? "").trim() === "") {
      index++;
    }
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

const written = [];
const unchanged = [];
const components = registry.components.map((doc) => doc.name);

for (const [section, frameworkDir] of frameworks) {
  const targetDir = join(docsDir, section, "components");
  mkdirSync(targetDir, { recursive: true });
  const pages = [];
  for (const name of components) {
    const sourceFile = join(sharedDir, name + ".mdx");
    if (!existsSync(sourceFile)) {
      continue;
    }
    pages.push(name);
    const target = join(targetDir, name + ".mdx");
    const docs = registry.components.find((doc) => doc.name === name);
    const content = pageFor(name, frameworkDir, readFileSync(sourceFile, "utf8"), docs);
    if (existsSync(target) && readFileSync(target, "utf8") === content) {
      unchanged.push(section + "/" + name);
      continue;
    }
    writeFileSync(target, content);
    written.push(section + "/" + name);
  }
  // The components index is shared prose too; it lists every component. Its
  // <ComponentGrid /> is bound to this framework so the cards stay inside the
  // section instead of falling through to the redirecting shared pages.
  const indexSource = join(sharedDir, "index.mdx");
  const indexTarget = join(targetDir, "index.mdx");
  if (existsSync(indexSource)) {
    const content = readFileSync(indexSource, "utf8").replace(
      /<ComponentGrid\s*\/>/g,
      `<ComponentGrid framework="${section}" />`,
    );
    if (!existsSync(indexTarget) || readFileSync(indexTarget, "utf8") !== content) {
      writeFileSync(indexTarget, content);
      written.push(section + "/index");
    }
  }
  const meta = JSON.stringify({ title: "Components", pages: ["index", ...pages] }, null, 2) + "\n";
  const metaFile = join(targetDir, "meta.json");
  if (!existsSync(metaFile) || readFileSync(metaFile, "utf8") !== meta) {
    writeFileSync(metaFile, meta);
  }
}

console.log(`framework-pages: ${written.length} written, ${unchanged.length} unchanged`);
