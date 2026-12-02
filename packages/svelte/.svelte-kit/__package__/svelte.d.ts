// Svelte 5 components are compiled .svelte files, and plain tsc does not know
// their type. The generated wrappers are the only .svelte imports inside this
// package; the props a host sees come from ./props, which is what a consumer
// names (`ButtonProps`), so a generic component type here costs no safety.
declare module "*.svelte" {
  import type { Component } from "svelte";

  const component: Component<Record<string, unknown>>;
  export default component;
}
