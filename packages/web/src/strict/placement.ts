// The placement attributes an anchored panel's element accepts, and their
// folding into the `placement` and `position` options a panel binding reads.
//
// Internal: not exported from any public subpath.

import { resolvePlacement } from "@bevelo/core";
import type { Alignment, Placement, Rect, Side } from "@bevelo/core";
import type { Coercion } from "../runtime/index";

/** `side`, `align`, `offset`, `align-offset` and `padding`, as attributes. */
export const PLACEMENT_BINDINGS: Record<string, Coercion> = {
  placement: "text",
  side: "text",
  align: "text",
  offset: "number",
  alignOffset: "number",
  padding: "number",
};

/** Host-only properties a function or an element has to travel through. */
export const PLACEMENT_PROPERTIES = ["boundary", "arrow", "arrowPadding"] as const;

const PLACEMENT_KEYS = ["side", "align", "offset", "alignOffset", "padding"] as const;

/**
 * Folds the attributes into `placement` and a `position` thunk; with
 * `withPlacement` the placement travels inside the thunk instead, for a
 * primitive that has no `placement` option. `placement` wins over
 * `side`/`align`, as on every adapter. The thunk reads the host's
 * `boundary`, `arrow` and `arrowPadding` properties when the binding asks, so a
 * later assignment is seen on the next reposition; a `position` the host set
 * itself is kept.
 */
export function foldPlacement(
  options: Record<string, unknown>,
  host: HTMLElement | undefined,
  defaults: { readonly placement: Placement; readonly offset?: number | undefined; readonly withPlacement?: boolean },
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...options };
  for (const key of PLACEMENT_KEYS) delete out[key];
  if (defaults.withPlacement === true) delete out["placement"];
  // On a server render there is no element yet: boundary and arrow fall back to their defaults.
  const props = (host ?? {}) as unknown as {
    readonly boundary?: (() => Rect | undefined) | undefined;
    readonly arrow?: (() => HTMLElement | undefined) | undefined;
    readonly arrowPadding?: number | undefined;
  };
  const resolve = () =>
    resolvePlacement({
      placement: options["placement"] as Placement | undefined,
      side: options["side"] as Side | undefined,
      align: options["align"] as Alignment | undefined,
      offset: options["offset"] as number | undefined,
      alignOffset: options["alignOffset"] as number | undefined,
      padding: options["padding"] as number | undefined,
      boundary: props.boundary,
      defaultPlacement: defaults.placement,
      defaultOffset: defaults.offset,
    });
  if (defaults.withPlacement !== true) out["placement"] = resolve().placement;
  if (out["position"] === undefined) {
    out["position"] = () => {
      const resolved = resolve();
      return {
        ...(defaults.withPlacement === true ? { placement: resolved.placement } : {}),
        offset: resolved.offset ?? defaults.offset,
        alignOffset: options["alignOffset"] as number | undefined,
        padding: resolved.padding,
        boundary: resolved.boundary,
        arrow: props.arrow,
        arrowPadding: props.arrowPadding,
      };
    };
  }
  return out;
}
