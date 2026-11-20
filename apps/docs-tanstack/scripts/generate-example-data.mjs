// Turns the built examples in public/examples into the data the docs pages
// render, one TypeScript module per component and framework:
//
//   src/generated/example-data/<framework>/<component>.ts
//     export const data: Record<"<component>/<variant>", ExamplePayload>
//
//   src/generated/example-data-index.ts
//     export const loaders: Record<"<framework>/<component>", () => import(...)>
//
// Each payload carries what a ComponentExample figure needs and nothing else:
// the example bundle's URLs (src, the framework's mount module, the chunks to
// preload, the example's stylesheets), the prerendered HTML that stands in
// until the bundle mounts, and the example's own source files, highlighted at
// build time so the client never runs a highlighter.
//
// Run by scripts/build-examples.mjs after the framework builds; safe to run
// alone once public/examples is built.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { getHighlighter } from "fumadocs-core/highlight";
import "./ts-hooks.mjs";

// reactVariantSource/stripBanner live in src/lib/frameworks.ts; the hooks above
// are what let a .mjs script import the app's TypeScript (extensionless
// imports, JSX), the same way generate-framework-examples.mjs does.
const { reactVariantSource, stripBanner } = await import("../src/lib/frameworks.ts");

const here = dirname(fileURLToPath(import.meta.url));
const appDir = join(here, "..");
const repoRoot = resolve(appDir, "..", "..");
const examplesRoot = join(repoRoot, "examples");
const builtRoot = join(appDir, "public/examples");
const outDir = join(appDir, "src/generated/example-data");

// Runtime folder -> the source file's extension and the shiki language its
// code is highlighted as. The page section "web-components" reads the "web"
// runtime's data; the loader maps between them.
const frameworks = {
  react: { ext: "tsx", lang: "tsx" },
  vue: { ext: "vue", lang: "vue" },
  svelte: { ext: "svelte", lang: "svelte" },
  solid: { ext: "tsx", lang: "tsx" },
  web: { ext: "ts", lang: "typescript" },
};

const themes = { light: "github-light-default", dark: "github-dark-default" };
const highlighters = new Map();
const highlighted = new Map();

async function highlight(code, lang) {
  const key = lang + "\n" + code;
  let html = highlighted.get(key);
  if (html === undefined) {
    let pending = highlighters.get(lang);
    if (pending === undefined) {
      pending = getHighlighter("js", { langs: [lang], themes: [themes.light, themes.dark] });
      highlighters.set(lang, pending);
    }
    const highlighter = await pending;
    const output = highlighter.codeToHtml(code, { lang, themes, defaultColor: false });
    html = output.slice(output.indexOf("<code>") + "<code>".length, output.lastIndexOf("</code>"));
    highlighted.set(key, html);
  }
  return html;
}

function readJson(path) {
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
}

/** The example's bundle URLs and placeholder HTML, resolved from the build's manifest. */
function modulesFor(name, framework, manifest, prerendered, fwStyles, stylesManifest) {
  const folder = framework;
  const entries = Object.entries(manifest);
  const find = (entry) =>
    entries.find(([, chunk]) => chunk.isEntry && chunk.name === entry)?.[0];
  const example = find(name);
  const mount = find("mount");
  if (!example || !mount) {
    return undefined;
  }
  const files = new Set();
  const add = (key) => {
    const chunk = manifest[key];
    if (!chunk || files.has(chunk.file)) {
      return;
    }
    files.add(chunk.file);
    chunk.imports?.forEach(add);
  };
  add(example);
  add(mount);
  const url = (file) => `/examples/${folder}/${file}`;
  const styleUrls = (fwStyles[name] ?? []).map(
    (source) => `/examples/styles/${stylesManifest[source]?.file ?? source}`,
  );
  return {
    src: url(manifest[example].file),
    mount: url(manifest[mount].file),
    preload: [...files].map(url),
    styles: styleUrls,
    html: prerendered[name],
  };
}

/**
 * One example's source files, as the code tab shows them: the example itself,
 * plus any examples/shared file it imports (rewritten to "./<file>" so a reader
 * can copy the pair). Highlighted HTML rides along so no client runs shiki.
 */
async function sourcesFor(name, framework) {
  const { ext, lang } = frameworks[framework];
  const [component, base] = name.split("/");
  // React's built file is a generated wrapper that only names the registry
  // variant; the source a reader wants is the variant's render() out of
  // examples/src/components/<name>.tsx, the same extraction the framework tabs
  // showed. The other frameworks' files are the examples themselves.
  if (framework === "react") {
    const source = reactVariantSource(component, component + "-" + base);
    if (source !== undefined) {
      return [{ name: base + "." + ext, lang, code: source, codeHtml: await highlight(source, lang) }];
    }
  }
  const directory = join(examplesRoot, "components", component, framework);
  const filename = `${base}.${ext}`;
  const filePath = join(directory, filename);
  if (!existsSync(filePath)) {
    return undefined;
  }
  const code = stripBanner(readFileSync(filePath, "utf8"));
  const files = [{ name: filename, lang, code: code.trimEnd() }];
  const shared = [...files[0].code.matchAll(/from "((?:\.\.\/)+shared\/[^"]+)"/g)].map(
    (match) => match[1],
  );
  for (const specifier of new Set(shared.filter((s) => !s.endsWith("/log")))) {
    const resolved = resolve(directory, specifier);
    const sharedFile = [`${resolved}.${ext}`, `${resolved}.ts`, resolved].find((file) =>
      existsSync(file),
    );
    if (!sharedFile) {
      continue;
    }
    files[0].code = files[0].code.replaceAll(`"${specifier}"`, `"./${basename(sharedFile)}"`);
    files.push({
      name: basename(sharedFile),
      lang,
      code: readFileSync(sharedFile, "utf8").trimEnd(),
    });
  }
  const out = [];
  for (const file of files) {
    out.push({ ...file, codeHtml: await highlight(file.code, file.lang) });
  }
  return out;
}

function basename(path) {
  return path.split("/").pop();
}

const index = {};
const written = [];
mkdirSync(outDir, { recursive: true });

for (const [framework] of Object.entries(frameworks)) {
  const folder = join(builtRoot, framework);
  if (!existsSync(join(folder, "manifest.json"))) {
    continue;
  }
  const manifest = readJson(join(folder, "manifest.json"));
  const prerendered = readJson(join(folder, "prerender.json"));
  const fwStyles = readJson(join(folder, "styles.json"));
  const stylesManifest = readJson(join(builtRoot, "styles", "manifest.json"));

  const byComponent = new Map();
  for (const [key, chunk] of Object.entries(manifest)) {
    if (!chunk.isEntry || chunk.name === "mount" || !chunk.name?.includes("/")) {
      continue;
    }
    const component = chunk.name.split("/")[0];
    if (!byComponent.has(component)) {
      byComponent.set(component, []);
    }
    byComponent.get(component).push(chunk.name);
  }

  for (const [component, names] of byComponent) {
    const data = {};
    for (const name of names.sort()) {
      const modules = modulesFor(name, framework, manifest, prerendered, fwStyles, stylesManifest);
      const sources = await sourcesFor(name, framework);
      if (modules === undefined && sources === undefined) {
        continue;
      }
      data[name] = { modules, sources };
    }
    if (Object.keys(data).length === 0) {
      continue;
    }
    const rel = `example-data/${framework}/${component}`;
    const file = join(outDir, framework, `${component}.ts`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(
      file,
      "// Generated by scripts/generate-example-data.mjs - do not edit.\n" +
        "import type { ExampleComponentData } from \"@/lib/example-data\";\n\n" +
        `export const data: ExampleComponentData = ${JSON.stringify(data)};\n`,
    );
    index[`${framework}/${component}`] = `() => import("./${rel}")`;
    written.push(`${framework}/${component}`);
  }
}

const indexFile = join(appDir, "src/generated/example-data-index.ts");
writeFileSync(
  indexFile,
  "// Generated by scripts/generate-example-data.mjs - do not edit.\n\n" +
    "export const loaders: Record<string, () => Promise<{ data: import(\"@/lib/example-data\").ExampleComponentData }>> = {\n" +
    Object.entries(index)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, load]) => `  ${JSON.stringify(key)}: ${load},`)
      .join("\n") +
    "\n};\n",
);

console.log(`example-data: ${written.length} component modules -> src/generated/example-data`);
