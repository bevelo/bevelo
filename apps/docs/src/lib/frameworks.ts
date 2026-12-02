import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

// Reads the examples tree with node:fs and parses it with the TypeScript
// compiler, so it must never reach a browser bundle. The only module that imports
// it is page-markdown.server.ts, which TanStack Start's import protection mocks
// for the client; the client's half of the same data is the generated map in
// src/generated/example-data/.

// The examples package keeps one example per variant per framework under
// examples/components/<name>/<framework>/<variant>.<ext>. The React tree is
// generated from the authored modules (examples/src/components/<name>.tsx) as
// thin references, so React's code is read out of the module that owns the
// variant; the other frameworks' files are read directly.

const repoRoot = path.resolve(/* turbopackIgnore: true */ process.cwd(), "../..");
const modulesRoot = path.join(/* turbopackIgnore: true */ repoRoot, "examples", "src", "components");
const examplesRoot = path.join(/* turbopackIgnore: true */ repoRoot, "examples", "components");

// The docs' framework names to the examples tree's directories; "web-components"
// pages document the "web" adapter's files.
const exampleDirs: Record<string, string> = {
  react: "react",
  vue: "vue",
  svelte: "svelte",
  solid: "solid",
  "web-components": "web",
};

const fenceLangs: Record<string, string> = {
  ".ts": "ts",
  ".tsx": "tsx",
  ".vue": "vue",
  ".svelte": "svelte",
};

const textCache = new Map<string, string>();

function readText(file: string): string {
  let text = textCache.get(file);
  if (text === undefined) {
    text = readFileSync(file, "utf8");
    textCache.set(file, text);
  }
  return text;
}

interface ModuleSource {
  text: string;
  file: ts.SourceFile;
}

const moduleCache = new Map<string, ModuleSource | null>();

function moduleSource(component: string): ModuleSource | null {
  const cached = moduleCache.get(component);
  if (cached !== undefined) {
    return cached;
  }
  const file = path.join(/* turbopackIgnore: true */ modulesRoot, component + ".tsx");
  if (!existsSync(file)) {
    moduleCache.set(component, null);
    return null;
  }
  const text = readText(file);
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  const module = { text, file: source };
  moduleCache.set(component, module);
  return module;
}

/** The "basic" variant's slug, or the component's first variant. */
export function exampleVariant(component: string, ids: string[]): string | undefined {
  const id = ids.find((candidate) => candidate === component + "-basic") ?? ids[0];
  if (id === undefined) {
    return undefined;
  }
  return id.startsWith(component + "-") ? id.slice(component.length + 1) : id;
}

function variantId(component: string, variant: string): string {
  return variant === component ? variant : component + "-" + variant;
}

function isUsed(name: string, body: string): boolean {
  return new RegExp("\\b" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b").test(body);
}

const DISPLAYED_IMPORTS = new Set(["react", "@bevelo/react", "@bevelo/core"]);

/** The module's imports that the variant uses, so the snippet stands on its own. */
function importsFor(module: ModuleSource, body: string): string {
  const lines: string[] = [];
  for (const statement of module.file.statements) {
    if (!ts.isImportDeclaration(statement) || statement.importClause?.isTypeOnly) {
      continue;
    }
    const from = statement.moduleSpecifier;
    if (!ts.isStringLiteralLike(from) || !DISPLAYED_IMPORTS.has(from.text)) {
      continue;
    }
    const clause = statement.importClause;
    const defaultName = clause?.name?.text;
    if (defaultName !== undefined && isUsed(defaultName, body)) {
      lines.push('import ' + defaultName + ' from "' + from.text + '";');
    }
    const bindings = clause?.namedBindings;
    if (bindings === undefined || !ts.isNamedImports(bindings)) {
      continue;
    }
    const names: string[] = [];
    for (const element of bindings.elements) {
      if (element.isTypeOnly) {
        continue;
      }
      const name = element.name.text;
      if (isUsed(name, body)) {
        names.push(element.propertyName === undefined ? name : element.propertyName.text + " as " + name);
      }
    }
    if (names.length > 0) {
      lines.push("import { " + names.join(", ") + ' } from "' + from.text + '";');
    }
  }
  return lines.join("\n");
}

function dedent(value: string): string {
  const lines = value.replace(/^\s*\n/, "").replace(/\s*$/, "").split("\n");
  const indents = lines
    .filter((line) => line.trim().length > 0)
    .map((line) => /^\s*/.exec(line)?.[0].length ?? 0);
  const least = indents.length > 0 ? Math.min(...indents) : 0;
  return lines.map((line) => line.slice(least)).join("\n");
}

function indent(value: string, spaces: number): string {
  const pad = " ".repeat(spaces);
  return value
    .split("\n")
    .map((line) => (line.trim().length === 0 ? "" : pad + line))
    .join("\n");
}

/** One variant's render() body, as a component a reader can copy. */
export function reactVariantSource(component: string, id: string): string | undefined {
  const module = moduleSource(component);
  if (module === null) {
    return undefined;
  }
  let found: ts.MethodDeclaration | undefined;
  const visit = (node: ts.Node): void => {
    if (found !== undefined) {
      return;
    }
    if (
      ts.isPropertyAssignment(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === "id" &&
      ts.isStringLiteralLike(node.initializer) &&
      node.initializer.text === id &&
      ts.isObjectLiteralExpression(node.parent)
    ) {
      for (const property of node.parent.properties) {
        if (ts.isMethodDeclaration(property) && property.body !== undefined && property.name.getText(module.file) === "render") {
          found = property;
          break;
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(module.file);
  if (found?.body === undefined) {
    return undefined;
  }
  const body = dedent(module.text.slice(found.body.getStart(module.file) + 1, found.body.end - 1));
  const imports = importsFor(module, body);
  return (imports === "" ? "" : imports + "\n\n") + "function Example() {\n" + indent(body, 2) + "\n}";
}

// The generated ports open with a banner saying the file is generated. The
// panel is there to show the port, so the banner goes; a file without one is
// shown exactly as written.
export function stripBanner(code: string): string {
  const text = code.trimStart();
  if (text.startsWith("<!--")) {
    const end = text.indexOf("-->");
    if (end >= 0 && text.slice(0, end).includes("generate-framework-examples")) {
      return text.slice(end + 3).replace(/^\s*\n/, "").trimEnd();
    }
  }
  const lines = text.split("\n");
  let index = 0;
  while (index < lines.length && (lines[index] ?? "").trimStart().startsWith("//")) {
    index += 1;
  }
  if (index > 0 && lines.slice(0, index).join("\n").includes("generate-framework-examples")) {
    return lines.slice(index).join("\n").replace(/^\s*\n/, "").trimEnd();
  }
  return code.trimEnd();
}

/** A component's own React example, as a component a reader can copy. */
export function reactExampleSource(component: string, ids: string[]): string | undefined {
  const variant = exampleVariant(component, ids);
  return variant === undefined ? undefined : reactVariantSource(component, variantId(component, variant));
}

function variantForId(component: string, id: string): string {
  return id.startsWith(component + "-") ? id.slice(component.length + 1) : id;
}

/**
 * One example file for one framework, verbatim minus the generated banner,
 * with the fence language its extension implies. React is the one framework
 * whose examples are generated references into the authored modules, so its
 * variants come from reactVariantSource instead.
 */
export function frameworkVariantSource(
  component: string,
  framework: string,
  id: string,
): { code: string; lang: string } | undefined {
  const dir = exampleDirs[framework];
  if (dir === undefined) {
    return undefined;
  }
  const variant = variantForId(component, id);
  const folder = path.join(/* turbopackIgnore: true */ examplesRoot, component, dir);
  if (!existsSync(folder)) {
    return undefined;
  }
  const file = readdirSync(folder).find((name) => name.startsWith(variant + "."));
  if (file === undefined) {
    return undefined;
  }
  const code = stripBanner(readText(path.join(/* turbopackIgnore: true */ folder, file)));
  return { code, lang: fenceLangs[path.extname(file)] ?? "text" };
}

/**
 * A component's first example file for one framework. Kept for callers that
 * predate per-variant Markdown expansion.
 */
export function frameworkExampleSource(
  component: string,
  framework: string,
  ids: string[],
): { code: string; lang: string } | undefined {
  const variant = exampleVariant(component, ids);
  return variant === undefined
    ? undefined
    : frameworkVariantSource(component, framework, variantId(component, variant));
}
