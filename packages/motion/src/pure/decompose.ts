// Lane decomposition: one CSS value as the numbers a track can carry.
//
// A stage track is a numeric lane; a colour, a unit pair or a complex string is
// not one number but several riding one template. decomposePair is the pure
// half: it decides whether two parsed values share a lane shape and, when they
// do, hands back the formatter plus both lane arrays. The live half puts one
// ordinary track on each lane, so springs, retargeting and settle detection
// stay exactly what a number track already does — no value-type tree.
//
// The compatibility rules are mixValue's, restated: the pair's output is always
// the *target's* shape, a kind or unit mismatch is a jump to the target rather
// than a plausible-looking wrong midpoint, and an opaque target is a jump.
// Rejected alternative: interpolating whatever numbers appear on both sides —
// "10px" to "20%" would animate to a place neither value names.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { ParsedValue } from "./types";

/** What a from/to pair decomposes into. */
export type ValuePlan =
  | {
      readonly kind: "lanes";
      /** Lane count; every lane is an ordinary numeric track. */
      readonly count: number;
      /** Rebuilds the CSS text from lane values, in lane order. */
      readonly format: (lanes: readonly number[]) => string;
      readonly from: readonly number[];
      readonly to: readonly number[];
    }
  /** No shared shape: the target is written once, at the segment's start. */
  | { readonly kind: "jump"; readonly value: string | number };

const JUMP = (value: string | number): ValuePlan => ({ kind: "jump", value });

/** mixValue's colour formatter, so a lane-built colour reads identically. */
function formatColor(lanes: readonly number[]): string {
  const r = Math.round(lanes[0] ?? 0);
  const g = Math.round(lanes[1] ?? 0);
  const b = Math.round(lanes[2] ?? 0);
  const a = Math.round((lanes[3] ?? 1) * 1000) / 1000;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/**
 * The lanes and formatter for a pair, or a jump when the shapes cannot share
 * one. `from` may be any parsed value; the rules mirror mixValue exactly so a
 * bundle and a scalar segment never disagree about what "compatible" means.
 */
export function decomposePair(from: ParsedValue, to: ParsedValue): ValuePlan {
  switch (to.kind) {
    case "opaque":
      return JUMP(to.text);
    case "number": {
      // A number target reads its source's numeric axis only: number and unit
      // both have one; anything else has no meaningful midpoint.
      if (from.kind === "number" || from.kind === "unit") {
        return {
          kind: "lanes",
          count: 1,
          format: (lanes) => String(lanes[0] ?? 0),
          from: [from.value],
          to: [to.value],
        };
      }
      return JUMP(to.value);
    }
    case "unit": {
      if (from.kind === "number") {
        return {
          kind: "lanes",
          count: 1,
          format: (lanes) => `${lanes[0] ?? 0}${to.unit}`,
          from: [from.value],
          to: [to.value],
        };
      }
      if (from.kind === "unit") {
        if (from.unit !== to.unit) return JUMP(`${to.value}${to.unit}`);
        return {
          kind: "lanes",
          count: 1,
          format: (lanes) => `${lanes[0] ?? 0}${to.unit}`,
          from: [from.value],
          to: [to.value],
        };
      }
      return JUMP(`${to.value}${to.unit}`);
    }
    case "color": {
      if (from.kind !== "color") return JUMP(formatColor(toToLanes(to)));
      return {
        kind: "lanes",
        count: 4,
        format: formatColor,
        from: [from.r, from.g, from.b, from.a],
        to: [to.r, to.g, to.b, to.a],
      };
    }
    case "complex": {
      if (
        from.kind !== "complex" ||
        from.values.length !== to.values.length ||
        from.format(from.values.map(() => 0)) !== to.format(to.values.map(() => 0))
      ) {
        return JUMP(to.format(to.values));
      }
      return {
        kind: "lanes",
        count: to.values.length,
        format: to.format,
        from: [...from.values],
        to: [...to.values],
      };
    }
  }
}

/** A colour as lane values, for the jump path's canonical rgba() text. */
function toToLanes(color: { r: number; g: number; b: number; a: number }): readonly number[] {
  return [color.r, color.g, color.b, color.a];
}
