// A writing-direction provider.
//
// There is no context object here, and that is the decision: the DOM already has
// one. A component that flips — radio's arrow keys, attached-tabs, the roving
// engine — asks with :dir() or reaches for the nearest [dir] ancestor, so the
// provider's whole job is to put the attribute where inheritance can do the
// work. A kit context would be a second answer to a question the DOM answers,
// and one that a portalled panel would leave behind.
//
// `direction` is the root's `dir` attribute, not a data attribute: a data
// attribute would tell a stylesheet which way the writing goes while leaving
// :dir() — and every engine that reads it — on the old direction.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";

export type PrimitiveDirection = "ltr" | "rtl";

export const PRIMITIVE_DIRECTIONS = ["ltr", "rtl"] as const;

export type PrimitiveDirectionOptions = {
  direction?: PrimitiveDirection;
};

export type PrimitiveDirectionState = {
  direction: PrimitiveDirection;
  rtl: boolean;
};

export type PrimitiveDirectionApi = {
  direction(): PrimitiveDirection;
  isRtl(): boolean;
};

function normalizeDirection(value: PrimitiveDirection | undefined): PrimitiveDirection {
  return value === "rtl" ? "rtl" : "ltr";
}

export const directionPrimitive = definePrimitive<
  PrimitiveDirectionOptions,
  PrimitiveDirectionState,
  PrimitiveDirectionApi
>({
  name: "direction",
  defaults: { direction: "ltr" },
  options: {
    direction: "string",
  },
  state: (options) => {
    const direction = normalizeDirection(options.direction);
    return { direction, rtl: direction === "rtl" };
  },
  sync: (options) => {
    const direction = normalizeDirection(options.direction);
    return { direction, rtl: direction === "rtl" };
  },
  api: ({ get, options }) => ({
    direction() {
      return normalizeDirection(options().direction);
    },
    isRtl() {
      // The state is kept in step by sync, and read here so a host that holds the
      // api sees the same answer the rendered provider does.
      return get().rtl;
    },
  }),
  slots: (_state, options) => {
    const direction = normalizeDirection(options.direction);
    const provider = {
      tag: "div",
      state: () => ({ direction, rtl: direction === "rtl" }),
      attrs: (): Record<string, AttrValue> => ({
        // The attribute, not a data attribute, is what makes :dir() and the
        // direction-aware components read the provider.
        dir: direction,
        "data-slot": "direction",
        "data-part": "direction",
        "data-direction": direction,
      }),
    };
    return {
      root: provider,
      // The generated composition surface's own name for the same element.
      direction: provider,
      /** Where the adapter puts the host's subtree. */
      content: {
        tag: "div",
        attrs: (): Record<string, AttrValue> => ({ "data-slot": "content" }),
      },
    };
  },
});
