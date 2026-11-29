// Which key moves focus where is the same decision in every collection the kit
// ships, and it is a decision, not a DOM read: it depends on the key, the
// group's orientation, the writing direction, and — for a text field sitting
// inside a group — on the caret. Keeping it here means a toolbar and a tablist
// cannot disagree about what ArrowLeft does in right-to-left text, and a custom
// `move` can reuse the same step instead of re-deriving it.
//
// The rejected alternative is one keydown switch per component: it is the copy
// that forgets rtl, or forgets that a text field inside a toolbar keeps its
// arrows until the caret reaches the edge, and both bugs look like "the
// component is broken" rather than "one of the copies is".

/** Which axes a group's arrows cover: `both` is for radios and ratings, where
 * every arrow moves, not only the two on the layout's axis.
 * @experimental
 */
export type FocusOrientation = "horizontal" | "vertical" | "both";

/**
 * How far a key moves: a count of parts, as in a PageUp of ten, or an end of the
 * group.
 * @experimental
 */
export type FocusStep = number | "first" | "last";

/**
 * The step a key asks for, or undefined when the key is not this group's.
 *
 * Right-to-left swaps the horizontal pair and leaves the vertical one alone,
 * because Up and Down are physical and Left and Right are the reading
 * direction's. `both` follows the radio rule for the same reason: Down and the
 * inline end go forward, Up and the inline start go back.
 * @experimental
 */
export function stepForKey(
  key: string,
  orientation: FocusOrientation,
  rtl: boolean,
): FocusStep | undefined {
  if (key === "Home") {
    return "first";
  }
  if (key === "End") {
    return "last";
  }
  const forward = rtl ? "ArrowLeft" : "ArrowRight";
  const backward = rtl ? "ArrowRight" : "ArrowLeft";
  if (orientation === "both") {
    if (key === "ArrowDown" || key === forward) {
      return 1;
    }
    if (key === "ArrowUp" || key === backward) {
      return -1;
    }
    return undefined;
  }
  if (orientation === "vertical") {
    if (key === "ArrowDown") {
      return 1;
    }
    if (key === "ArrowUp") {
      return -1;
    }
    return undefined;
  }
  if (key === forward) {
    return 1;
  }
  if (key === backward) {
    return -1;
  }
  return undefined;
}

/**
 * A caret, as far as "does this field keep the arrow key" needs to know.
 * `null` for an end means the part has no caret at all, like a checkbox.
 * @experimental
 */
export interface CaretField {
  /** Where the selection starts, in the value's own units. */
  readonly start: number | null;
  /** Where it ends; equal to `start` when nothing is selected. */
  readonly end: number | null;
  /** The value's length, so the end of the text is knowable. */
  readonly length: number;
  /** Whether the field is laid out right to left. */
  readonly rtl?: boolean;
  /** Whether the field uses Up and Down itself, like a textarea or a number field. */
  readonly usesUpDown?: boolean;
}

/**
 * Whether a text field inside a group keeps a key for its caret instead of
 * letting the group move focus.
 *
 * Home and End always belong to the caret. Left and Right belong to it until it
 * reaches the end it points at, and a field with a selection keeps them because
 * the first press collapses the selection — the behaviour every text field has
 * and every toolbar has to not break. A field with no caret (a checkbox inside a
 * toolbar) keeps nothing, so the toolbar still works.
 * @experimental
 */
export function fieldKeepsKey(key: string, field: CaretField): boolean {
  if (key === "Home" || key === "End") {
    return true;
  }
  if (key === "ArrowUp" || key === "ArrowDown") {
    return field.usesUpDown === true;
  }
  if (key !== "ArrowLeft" && key !== "ArrowRight") {
    return false;
  }
  if (field.start === null || field.end === null) {
    return false;
  }
  if (field.start !== field.end) {
    return true;
  }
  const backward = key === (field.rtl === true ? "ArrowRight" : "ArrowLeft");
  return backward ? field.start > 0 : field.end < field.length;
}
