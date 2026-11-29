// A separator, as a primitive: orientation, meaning and name, and nothing else.
//
// Decorative and semantic separators are different things, not a flag on one
// thing: a decorative line is removed from the accessibility tree entirely
// (role=none and no ARIA), while a semantic one is exposed as a separator and
// needs a name when it is not obvious from context. The attributes are the ones
// components/separator.ts has always emitted, moved here so an adapter can put
// them on the host's own element; that file stays for the Vue/Svelte/Web
// adapters until they migrate.
//
// @experimental — the primitive shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";

export type PrimitiveSeparatorOrientation = "horizontal" | "vertical";

export type PrimitiveSeparatorOptions = {
  orientation?: PrimitiveSeparatorOrientation;
  /** A line that is only decoration: no role, no ARIA. Defaults to semantic. */
  decorative?: boolean;
  /** The accessible name of a semantic separator. Ignored when decorative. */
  label?: string;
};

export type PrimitiveSeparatorState = {
  orientation: PrimitiveSeparatorOrientation;
  decorative: boolean;
  label: string;
};

function derive(options: PrimitiveSeparatorOptions): PrimitiveSeparatorState {
  return {
    orientation: options.orientation ?? "horizontal",
    decorative: options.decorative === true,
    label: options.label ?? "",
  };
}

export const separatorPrimitive = definePrimitive<
  PrimitiveSeparatorOptions,
  PrimitiveSeparatorState
>({
  name: "separator",
  defaults: { orientation: "horizontal", decorative: false, label: "" },
  options: {
    orientation: "string",
    decorative: "boolean",
    label: "string",
  },
  state: derive,
  sync: derive,
  slots: () => ({
    root: {
      tag: "div",
      attrs: (current) => {
        const attrs: Record<string, AttrValue> = {
          role: current.decorative ? "none" : "separator",
          "data-slot": "separator",
          "data-part": "separator",
          // A decorative separator carries no ARIA at all: aria-orientation
          // would announce a role the element does not have.
          "aria-orientation": current.decorative ? undefined : current.orientation,
          "aria-label":
            current.decorative || current.label === "" ? undefined : current.label,
          "data-orientation": current.orientation,
          "data-decorative": current.decorative ? "" : undefined,
          "data-label":
            !current.decorative && current.label !== "" ? current.label : undefined,
        };
        return attrs;
      },
    },
  }),
});
