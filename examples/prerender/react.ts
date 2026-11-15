// The React adapter's prerender module, ported from the reference kit's
// examples/prerender/react.ts.
//
// Reference: the module globs every variant file and renders one to a string
// with react-dom/server. Both halves are kept here — the glob over the
// generated tree (components/<name>/react/<variant>.tsx) and `render` — so a
// Vite build that wants per-variant markup has the entry point the reference
// has.
//
// What is different, and why this is not the module `pnpm prerender` calls:
// this kit's components own their DOM and build it when they are placed on a
// page. renderToString runs no effects and there is no document, so for this kit
// it returns an empty container — correct for React, useless as markup. (Before
// the adapter learned to skip instance creation on a host with no DOM, it threw
// `ReferenceError: document is not defined` instead, which broke every server
// render of a host app.) The build-time prerender therefore lives in
// scripts/prerender.mjs, which stands up a jsdom, mounts each example with
// react-dom/client, lets its layout effects run, and serialises what is left —
// the same idea, the only order that works here.
//
// The glob is a Vite build-time transform, not a property of ImportMeta at
// runtime, and this package's tsconfig does not pull Vite's client types, so the
// one call is typed here rather than by a global reference (the same shape
// apps/docs/src/sources.ts uses).

import { createElement } from "react";
import { renderToString } from "react-dom/server";
import type { ComponentType } from "react";

/** One variant file from the generated tree. */
export interface ExampleModule {
  /** The variant, as the generated file exports it. */
  Example: ComponentType;
}

/** The one Vite call this module needs, typed locally (see the note above). */
interface GlobImportMeta {
  glob(pattern: string | string[]): Record<string, () => Promise<ExampleModule>>;
}

/**
 * Every generated variant module, keyed by its path relative to examples/.
 * Vite resolves the lazy imports; nothing is loaded until a module is used.
 */
export const examples: Record<string, () => Promise<ExampleModule>> = (
  import.meta as ImportMeta & GlobImportMeta
).glob("../components/*/react/*.tsx");

/** One variant module's markup, produced by rendering it once. */
export function render(module: ExampleModule): string {
  return renderToString(createElement(module.Example));
}
