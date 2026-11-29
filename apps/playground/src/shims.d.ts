// Framework single-file components, as modules. The harness imports an example
// the way its framework does - a `.vue` or `.svelte` file - and each import is
// typed by the framework's own compiler types rather than by this program, which
// is why these shims name the framework's Component type and nothing narrower.

declare module "*.vue" {
  import type { Component } from "vue";
  const component: Component;
  export default component;
}

declare module "*.svelte" {
  import type { Component } from "svelte";
  const component: Component;
  export default component;
}

declare module "*.css";
