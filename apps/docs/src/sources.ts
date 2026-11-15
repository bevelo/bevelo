/**
 * The example sources, read at build time.
 *
 * The page shows the module that actually produced an example, not a copy
 * written by hand: Vite's raw glob turns each example module into a string while
 * the app is built, so the text and the rendered example cannot drift. Nothing
 * is fetched at runtime and nothing is written into prerendered.json — that file
 * is the examples' build-time markup, a different artefact.
 *
 * The pattern is relative to this file. `apps/docs/src` sits three directories
 * below the repo root (src -> docs -> apps -> ui-next), so the spec's
 * `../examples/src/components/*.tsx` has one more `../` here: the shorter form
 * resolves to `apps/examples`, which does not exist.
 *
 * The glob is a build-time transform, not a property of `ImportMeta` at runtime,
 * and this app's tsconfig does not pull Vite's ambient client types (the
 * toolchain is vite-plus, whose client types live under another package name),
 * so the one call is typed here rather than by a global reference.
 */

interface RawModuleGlob {
  glob(
    pattern: string,
    options: { query: string; import: string; eager: true },
  ): Record<string, string>;
}

const rawModules = (import.meta as ImportMeta & RawModuleGlob).glob(
  "../../../examples/src/components/*.tsx",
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
