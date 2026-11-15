/**
 * The example sources, read at build time.
 *
 * The page shows the file that actually produced an example, not a copy written
 * by hand: Vite's raw glob turns each example file into a string while the app is
 * built, so the text and the rendered example cannot drift. Nothing is fetched at
 * runtime and nothing is written into prerendered.json — that file is the
 * examples' build-time markup, a different artefact.
 *
 * There are two levels here, because the examples have two:
 *
 *  1. The authored module, examples/src/components/<name>.tsx, holds a
 *     component's prose and every variant in one file. That is the code, and
 *     sourceFor is the lookup for it.
 *  2. The generated tree, examples/components/<name>/react/<variant>.tsx, holds
 *     one file per variant: it names the variant in the module's doc and exports
 *     its render function, so the docs can open one variant instead of the whole
 *     module. Those files are references, not copies (scripts/split.mjs writes
 *     them), and sourceForVariant is the lookup for them. The frame prefers the
 *     variant file and falls back to the module, because the module is what is
 *     guaranteed to exist and to be the code.
 *
 * The patterns are relative to this file. `apps/docs/src` sits three directories
 * below the repo root (src -> docs -> apps -> ui-next), so a spec that writes
 * `../examples/...` has one more `../` here: the shorter form resolves to
 * `apps/examples`, which does not exist.
 *
 * The glob is a build-time transform, not a property of `ImportMeta` at runtime,
 * and this app's tsconfig does not pull Vite's ambient client types (the
 * toolchain is vite-plus, whose client types live under another package name),
 * so the calls are typed here rather than by a global reference.
 */

interface RawModuleGlob {
  glob(
    pattern: string,
    options: { query: string; import: string; eager: true },
  ): Record<string, string>;
}

// Both calls must stay as direct `import.meta.glob(...)` calls with the cast
// around `import.meta`: the transform is syntactic, and a glob hoisted into a
// local function is not rewritten at build time (it is undefined at runtime).

const rawModules = (import.meta as ImportMeta & RawModuleGlob).glob(
  "../../../examples/src/components/*.tsx",
  { query: "?raw", import: "default", eager: true },
);

const rawVariants = (import.meta as ImportMeta & RawModuleGlob).glob(
  "../../../examples/components/*/react/*.tsx",
  { query: "?raw", import: "default", eager: true },
);

/** `../../examples/src/components/button.tsx` -> `button`. Holds for files only. */
function componentNameFromPath(path: string): string {
  const file = path.slice(path.lastIndexOf("/") + 1);
  return file.endsWith(".tsx") ? file.slice(0, -".tsx".length) : file;
}

const byComponent: Record<string, string> = {};
for (const [path, text] of Object.entries(rawModules)) {
  byComponent[componentNameFromPath(path)] = text;
}

/**
 * One variant's file: the generated reference and the path it lives at.
 *
 * The code is the variant file's text, not the module's. It is short on purpose —
 * it is the generated boilerplate that names the variant — and the frame shows the
 * module's file path in its footer, so a reader who wants the code itself follows
 * the path rather than mistaking the reference for it.
 */
export interface VariantSource {
  /** The variant file's text, as Vite read it. */
  code: string;
  /** The path a reader can find the file at, shown in the frame's footer. */
  path: string;
}

/** Variant id -> slug: the generator makes ids `<component>-<variant>`. */
function variantSlug(component: string, variantId: string): string {
  const prefix = component + "-";
  return variantId.startsWith(prefix) ? variantId.slice(prefix.length) : variantId;
}

/** `../../../examples/components/button/react/basic.tsx` -> "button/basic". */
function variantKeyFromPath(path: string): string | undefined {
  const parts = path.split("/");
  const file = parts[parts.length - 1];
  const component = parts[parts.length - 3];
  if (file === undefined || component === undefined) {
    return undefined;
  }
  const variant = file.endsWith(".tsx") ? file.slice(0, -".tsx".length) : file;
  return component + "/" + variant;
}

const byVariant: Record<string, VariantSource> = {};
for (const [path, code] of Object.entries(rawVariants)) {
  const key = variantKeyFromPath(path);
  if (key === undefined) {
    continue;
  }
  byVariant[key] = {
    code,
    path: path.slice(path.indexOf("examples/")) || path,
  };
}

/** Every example module, keyed by the component's package subpath. */
export const sources: Readonly<Record<string, string>> = Object.freeze(byComponent);

/** The module source for one component, or undefined if its file is not registered. */
export function sourceFor(component: string): string | undefined {
  return sources[component];
}

/** The path a reader can find the module at, shown above the code. */
export function sourcePath(component: string): string {
  return `examples/src/components/${component}.tsx`;
}

/**
 * One variant's generated file, or undefined when the tree has no file for it.
 *
 * `variantId` is the example id ("button-basic") or the bare variant slug
 * ("basic"); both name the same generated file, and accepting either keeps the
 * caller from re-deriving the convention. Undefined is not an error: a component
 * module can gain a variant before `node examples/scripts/split.mjs` runs, and
 * the caller falls back to sourceFor(component).
 */
export function sourceForVariant(component: string, variantId: string): VariantSource | undefined {
  return byVariant[component + "/" + variantSlug(component, variantId)];
}
