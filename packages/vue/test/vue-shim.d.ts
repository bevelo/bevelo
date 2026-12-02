// A .vue file has no type of its own under plain tsc; only vue-tsc reads one.
//
// The generated example tree imports Vue SFCs from examples/, so the tests that
// mount them need the module shape declared once. It is deliberately loose: the
// props a Vue host sees are the adapter's types (from ./src), and this
// declaration only says "a component", never what its props are.

// `import.meta.glob` is Vite's, compiled away before the test runs; the
// schema-coverage test uses it to read the adapter's sources.
interface ImportMeta {
  glob<Module = unknown>(
    pattern: string,
    options: { readonly eager: true; readonly query?: string; readonly import?: string },
  ): Record<string, Module>;
}

declare module "*.vue" {
  import type { Component } from "vue";

  const component: Component;
  export default component;
}
