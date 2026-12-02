// Props types shared by the Svelte components. Each component declares and
// exports its own props interface in its module script, built from the
// primitive's options with `PrimitiveProps`, and the package root re-exports
// every one of them.
//
// @stable — follows semver.

import type { PrimitiveInput, PrimitiveOptions } from "@bevelo/core";
import type { HTMLAttributes } from "svelte/elements";

/**
 * The props of a primitive-backed component: every option of the primitive, the
 * component's own `Own` props (which replace an option of the same name), and
 * the HTML attributes of the element the remaining props spread onto.
 */
export type PrimitiveProps<
  Options extends PrimitiveOptions,
  Own extends object = object,
  Root extends EventTarget = HTMLElement,
> = Own &
  Omit<PrimitiveInput<Options>, keyof Own> &
  Omit<HTMLAttributes<Root>, keyof Options | keyof Own>;
