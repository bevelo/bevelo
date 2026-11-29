// A keyboard key, or a chord of keys, as a primitive.
//
// The element is a real `<kbd>`, the only element a reader is told is a key. A
// chord renders one `key` part per key with a decorative `separator` part
// between them: the separator is aria-hidden while the keys themselves are real
// text, so a reader hears "Ctrl K" however the component is styled.
//
// Keys are text, never markup. `keys` is normalised once, here: blank keys are
// dropped (a caller that maps over a list should not have to), and the
// normalised array keeps its identity across updates when its content is
// unchanged so an adapter's per-render update does not look like a state change.
//
// @experimental — the primitive shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";

export type PrimitiveKbdSize = "sm" | "md";

export type PrimitiveKbdOptions = {
  /** A single key label, used when no keys are given. */
  label?: string;
  /** The keys of a chord, in reading order. Blank keys are dropped. */
  keys?: readonly string[];
  /** What sits between two keys of a chord; decorative. */
  separator?: string;
  size?: PrimitiveKbdSize;
};

export type PrimitiveKbdState = {
  label: string;
  /** The keys that survived normalisation. */
  keys: readonly string[];
  separator: string;
  size: PrimitiveKbdSize;
};

function normalize(keys: readonly string[] | undefined): readonly string[] {
  return (keys ?? []).filter((key) => key.trim() !== "");
}

function sameKeys(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((key, index) => key === right[index]);
}

function derive(options: PrimitiveKbdOptions): PrimitiveKbdState {
  return {
    label: options.label ?? "",
    keys: normalize(options.keys),
    separator: options.separator ?? "+",
    size: options.size ?? "md",
  };
}

export const kbdPrimitive = definePrimitive<PrimitiveKbdOptions, PrimitiveKbdState>({
  name: "kbd",
  defaults: { label: "", keys: [], separator: "+", size: "md" },
  options: {
    label: "string",
    keys: "value",
    separator: "string",
    size: "string",
  },
  state: derive,
  // Keep the array identity when only a fresh-but-equal array arrived: the
  // kernel compares state fields with Object.is, and a new array on every
  // render would notify forever in an adapter that updates after each render.
  sync: (options, state) => {
    const next = derive(options);
    return sameKeys(next.keys, state.keys) ? { ...next, keys: state.keys } : next;
  },
  slots: () => ({
    root: {
      tag: "kbd",
      attrs: (current) => {
        const count = current.keys.length;
        const attrs: Record<string, AttrValue> = {
          "data-slot": "kbd",
          "data-size": current.size,
          "data-keys": count === 0 ? undefined : count,
          // A chord needs a host-provided name; a single key's own text is
          // already its name, so an identical aria-label there would only pin
          // the words against translation.
          "aria-label": current.label === "" || count === 0 ? undefined : current.label,
        };
        return attrs;
      },
    },
    key: {
      tag: "kbd",
      when: (current, _options, address) =>
        address.index === undefined || address.index < current.keys.length,
      attrs: () => ({ "data-slot": "kbd-key", "data-part": "key" }),
      state: (current, _options, address) => {
        const index = address.index ?? 0;
        return {
          key: current.keys[index] ?? "",
          index,
          last: index === current.keys.length - 1,
        };
      },
    },
    separator: {
      tag: "span",
      // Only between two keys: the first and the last key have nothing to their
      // outside, and a separator there would be read as part of the chord.
      when: (current, _options, address) =>
        address.index !== undefined &&
        address.index > 0 &&
        address.index < current.keys.length,
      attrs: () => ({ "data-slot": "kbd-separator", "aria-hidden": "true" }),
      state: (current, _options, address) => ({
        separator: current.separator,
        index: address.index,
      }),
    },
  }),
});
