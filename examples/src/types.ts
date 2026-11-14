import type { ReactNode } from "react";

/**
 * One runnable example. Examples are data, not pages: the docs app and the
 * playground render the same list, so what is documented is what is scraped
 * from source and executed.
 */
export interface Example {
  /** Stable id, `<component>-<variant>`. */
  id: string;
  /** Component this example belongs to. */
  component: string;
  /** Variant name shown in the UI. */
  title: string;
  /** One or two sentences: what the example shows. */
  description: string;
  /** The example itself. */
  render(): ReactNode;
}
