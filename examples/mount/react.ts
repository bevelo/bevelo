// The React adapter's mount helpers: `mount` renders a variant module into a
// host element and returns the unmount, and `ExampleRoot` renders one inside an
// existing tree, optionally with a log context the variant can write to.
//
// A "variant module" is one file from the variant tree
// (components/<name>/react/<variant>.tsx): it exports `Example`.

import { createElement } from "react";
import { createRoot } from "react-dom/client";
import type { ComponentType } from "react";
import { LogContext } from "../shared/react/log";

/** One variant file from the variant tree. */
export interface ExampleModule {
  /** The variant, as the file exports it. */
  Example: ComponentType;
}

/**
 * Renders a variant module into a host element, and returns the unmount.
 */
export function mount(module: ExampleModule, host: HTMLElement): () => void {
  const root = createRoot(host);
  root.render(createElement(module.Example));
  return () => {
    root.unmount();
  };
}

/**
 * A variant module as a React component, for a host that already has a tree.
 */
export function ExampleRoot({
  module,
  log,
}: {
  module: ExampleModule;
  log?: (message: string) => void;
}) {
  if (log) {
    return createElement(LogContext.Provider, { value: log }, createElement(module.Example));
  }
  return createElement(module.Example);
}
