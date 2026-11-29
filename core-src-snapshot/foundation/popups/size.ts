// How big the popup may be: the room its side leaves, and what to do when that
// is not enough.
//
// The answer is two sizes, two caps and one strategy. The caps are what a
// stylesheet writes into max-width and max-height; the strategy says what the cap
// means and is the part a component cannot compute for itself: the content fits,
// it fits only by scrolling inside, or it cannot fit — the room is below the
// smallest box worth showing, and the popup has to change shape (a sheet, a
// full-width list) rather than shrink.
//
// The rejected alternative is what most popup code does: cap and scroll
// unconditionally. A menu with four rows of room becomes a four-row menu, which
// is right, and a menu with eight pixels of room becomes an eight-pixel sliver,
// which is not. Reporting the third case is the only way a host can tell the two
// apart, and deciding it needs the content's measured size — so the content size
// is an input and this module still measures nothing.
//
// A per-axis answer is kept rather than one number because a wide panel is capped
// on its width and not its height: the strategy is the worse of the two axes, so
// a host has one answer to branch on and the caps it needs for CSS.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import type { Size } from "../../engines/positioning";
import { availableSpace } from "./axis";
import type { RoomInput } from "./axis";

/** What the cap means: it fits, it scrolls inside, or it cannot fit at all. */
export type SizeStrategy = "fit" | "scroll" | "overflow";

/** What a caller has to know before asking. */
export interface SolveSizeInput extends RoomInput {
  /** The size the content wants before any cap, as the host measured it. */
  readonly content: Size;
  /**
   * The smallest box still worth showing. Below it the popup overflows and the
   * host changes its shape; the alternative is a scrollable sliver nobody can
   * aim at. Either axis may be named on its own: a menu has a useful minimum
   * height and no minimum width.
   */
  readonly minimum?: Partial<Size> | undefined;
}

/** The answer: what the box is, what to cap it to, and what that means. */
export interface SizeSolution {
  readonly width: number;
  readonly height: number;
  readonly maxWidth: number;
  readonly maxHeight: number;
  /** The room the side leaves, for whatever else a stylesheet wants. */
  readonly available: Size;
  readonly strategy: SizeStrategy;
}

interface AxisFit {
  readonly size: number;
  readonly limit: number;
  readonly strategy: SizeStrategy;
}

/**
 * One axis' answer.
 *
 * A cap below one pixel is not a box, so one pixel is the floor even when the
 * caller names no minimum: "scroll" always leaves something to scroll, and the
 * zero-height panel an anchor dragged off the page would otherwise get is
 * reported as the overflow it is.
 */
function fitAlong(content: number, available: number, minimum: number): AxisFit {
  if (content <= available) {
    return { size: content, limit: available, strategy: "fit" };
  }
  if (available >= Math.max(1, minimum)) {
    return { size: available, limit: available, strategy: "scroll" };
  }
  // The cap would be unusable, so the box keeps the size it wants and the host
  // is told it does not fit. Shrinking here would hide the fact that matters.
  return { size: content, limit: content, strategy: "overflow" };
}

/** The worse of two axes' strategies, which is the one a host has to handle. */
function worse(across: SizeStrategy, along: SizeStrategy): SizeStrategy {
  if (across === "overflow" || along === "overflow") {
    return "overflow";
  }
  return across === "scroll" || along === "scroll" ? "scroll" : "fit";
}

/**
 * How large a popup may be on a side, and what that means.
 *
 * The content size is the honest measurement of what the popup wants; the answer
 * never invents a size the content cannot have. A host that only wants the cap
 * reads `maxHeight` and ignores the strategy, and gets today's behaviour; a host
 * that reads the strategy can turn an overflow into a sheet.
 */
export function solveSize(input: SolveSizeInput): SizeSolution {
  const available = availableSpace(input);
  const width = fitAlong(input.content.width, available.width, input.minimum?.width ?? 0);
  const height = fitAlong(input.content.height, available.height, input.minimum?.height ?? 0);
  return {
    width: width.size,
    height: height.size,
    maxWidth: width.limit,
    maxHeight: height.limit,
    available,
    strategy: worse(width.strategy, height.strategy),
  };
}
