// The React adapter's mount helpers, ported from the reference kit's
// examples/mount/react.ts.
//
// Reference: examples/mount/react.ts exports one component, ExampleRoot, which
// renders a variant module's `Example` inside a log context so the docs can show
// what the example logged. We do not need the context: an example in this repo
// renders its own log (the `<p data-log>` the variant owns), so the log travels
// with the markup instead of through React context, and the docs frame has
// nothing to thread. What is left is the adapter's job — mounting a variant
// module into a host element and taking it down again.
//
// A "variant module" is one file from the generated tree
// (components/<name>/react/<variant>.tsx): it exports `Example`, which is the
// module's own render function. That is why mounting here and mounting the
// registry's example directly are the same thing at runtime.

import { createElement } from "react";
import { createRoot } from "react-dom/client";
import type { ComponentType } from "react";

/** One variant file from the generated tree. */
export interface ExampleModule {
  /** The variant, as the generated file exports it. */
  Example: ComponentType;
}

/**
 * Renders a variant module into a host element, and returns the unmount.
 *
 * The caller owns the host's lifetime; this owns only the React root, so the
 * unmount removes what React rendered and leaves the element in place (the docs
 * frame reuses its stage element between examples).
 */
export function mount(module: ExampleModule, host: HTMLElement): () => void {
  const root = createRoot(host);
  root.render(createElement(module.Example));
  return () => {
    root.unmount();
  };
}

/**
 * A variant module as a React component, for a host that already has a tree
 * (the docs preview renders this in place of an app root).
 */
export function ExampleRoot({ module }: { module: ExampleModule }) {
  return createElement(module.Example);
}
