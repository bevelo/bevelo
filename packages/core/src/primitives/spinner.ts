// A spinner as a headless primitive: the size, the label and the decorative
// flag, plus the attrs that carry them. No view; an adapter owns the two spans.
//
// The announcement rule lives here so every adapter agrees: a spinner is a
// polite status named by its label, and a spinner with no label — or one marked
// decorative — is a silent ring, because the region around it already names the
// wait. "decorative" exists for the composition case: a loader that draws a
// spinner beside its own label must not announce the same wait twice.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { definePrimitive } from "../primitive";

/** The three sizes the ported stylesheet has rules for. */
export type PrimitiveSpinnerSize = "sm" | "md" | "lg";

export type PrimitiveSpinnerOptions = {
  size?: PrimitiveSpinnerSize;
  /** The accessible name; empty makes a decorative ring. */
  label?: string;
  /** Renders the ring with no announcement, for a loader that already speaks. */
  decorative?: boolean;
};

export type PrimitiveSpinnerState = {
  size: PrimitiveSpinnerSize;
  label: string;
  /** True when the ring carries no role and no name. */
  decorative: boolean;
};

/** A spinner has no imperative surface; its api is empty on purpose. */
export type PrimitiveSpinnerApi = Record<string, never>;

function stateOf(options: PrimitiveSpinnerOptions): PrimitiveSpinnerState {
  const label = options.label ?? "Loading";
  return {
    size: options.size ?? "md",
    label,
    // An empty label cannot name a live region, so it is decorative by
    // definition: role=status without a name announces "status" and nothing
    // useful.
    decorative: options.decorative === true || label === "",
  };
}

export const spinnerPrimitive = definePrimitive<
  PrimitiveSpinnerOptions,
  PrimitiveSpinnerState,
  PrimitiveSpinnerApi
>({
  name: "spinner",
  defaults: { size: "md", label: "Loading", decorative: false },
  options: {
    size: "string",
    label: "string",
    decorative: "boolean",
  },
  state: stateOf,
  sync: (options) => stateOf(options),
  api: () => ({}) as PrimitiveSpinnerApi,
  slots: () => ({
    root: {
      tag: "span",
      state: (current) => ({
        size: current.size,
        label: current.label,
        decorative: current.decorative,
      }),
      attrs: (current) => ({
        "data-slot": "spinner",
        "data-size": current.size,
        "data-decorative": current.decorative ? "" : undefined,
        // Neither role nor name on a decorative ring: role=status would announce
        // a second wait beside the loader's own.
        role: current.decorative ? undefined : "status",
        "aria-label": current.decorative ? undefined : current.label,
        "aria-hidden": current.decorative ? "true" : undefined,
      }),
    },
    ring: {
      tag: "span",
      state: (current) => ({
        size: current.size,
        decorative: current.decorative,
      }),
      attrs: () => ({
        "data-slot": "spinner-ring",
        "data-part": "ring",
        "aria-hidden": "true",
      }),
    },
  }),
});
