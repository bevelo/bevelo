// The Solid adapter for the rating primitive.
//
// The primitive owns the value (a hybrid: a host write takes over the next
// render, a click writes the primitive's copy), the star states, the half-star
// grid, the keyboard model and the pointer preview. This wrapper places the root,
// one star per star and the hidden form carrier.
//
// The star glyph is the component's own content, which the kernel cannot render:
// the wrapper puts it inside each star part. The star's tag follows the mode — a
// button normally, a span when `readOnly`, because the slider already announces
// the value and a read-only star is only its picture.
//
// @stable — follows semver.

import { For, createMemo, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { ratingStarFractionForPress, ratingStarIndexForInput } from "@ui-kit/dom";
import { ratingPrimitive } from "@ui-kit/core/primitives/rating";
import type { PrimitiveRatingOptions } from "@ui-kit/core/primitives/rating";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";

const STAR = "\u2605";

/**
 * `onChange` is the canonical schema name; the kit's older `onValueChange` still
 * works as an alias. The kernel folds the alias, so a host writes either name and
 * gets one call per gesture.
 */
export type RatingProps = {
  /** The current value; 0 means unrated. */
  value?: number;
  max?: number;
  /** Shows the value but refuses every change. */
  readOnly?: boolean;
  /** Refuses every change and leaves the tab order. */
  disabled?: boolean;
  allowHalf?: boolean;
  /** Accessible name of the slider. */
  label?: string;
  /** Form field name; when present a hidden input submits the rating. */
  name?: string;
  /** The new value, after the component accepted it. */
  onChange?: ((value: number) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ((value: number) => void) | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<Record<string, unknown>>;
  /** The root element (role="slider"). */
  ref?: unknown;
  id?: string;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type RatingHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

const OPTION_KEYS = [
  "value",
  "max",
  "readOnly",
  "disabled",
  "allowHalf",
  "label",
  "name",
  "onChange",
  "onValueChange",
  "render",
] as const;

/** One star: the button (or the picture, when read-only) and its glyph. */
function RatingStarNode(props: {
  readonly handle: RatingHandle;
  readonly index: number;
  readonly readOnly: boolean;
}): JSX.Element {
  const options = {
    get index(): number {
      return props.index;
    },
    get tag(): string {
      return props.readOnly ? "span" : "button";
    },
  };
  return usePart(props.handle, "star", () => ({ children: STAR }), undefined, options);
}

export function Rating(props: RatingProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  // A function, not an object: the adapter reads it inside its update effect, so
  // every prop read here is tracked and a changed option reaches the primitive.
  const options = (): Partial<PrimitiveRatingOptions> => ({
    value: local.value ?? 0,
    max: local.max ?? 5,
    readOnly: local.readOnly === true,
    disabled: local.disabled === true,
    allowHalf: local.allowHalf === true,
    label: local.label ?? "Rating",
    name: local.name ?? "",
    starIndexForInput: ratingStarIndexForInput,
    starFractionForPress: ratingStarFractionForPress,
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onValueChange === undefined ? {} : { onValueChange: local.onValueChange }),
  });

  const handle = usePrimitive(ratingPrimitive, options);
  const state = (): { max: number; readOnly: boolean } =>
    handle.state() as unknown as { max: number; readOnly: boolean };

  // One index per star; the memo reads only the count, so a value change does
  // not rebuild the star components.
  const stars = createMemo(() => {
    const count = state().max;
    return Array.from({ length: count }, (_unused, index) => index);
  });

  const input = usePart(handle, "input");

  // Built once: the stars follow the value through their own parts, so the
  // element tree does not need rebuilding on every notify.
  const content = [
    <For each={stars()}>
      {(index) => (
        <RatingStarNode
          handle={handle as unknown as RatingHandle}
          index={index}
          readOnly={state().readOnly === true}
        />
      )}
    </For>,
    input,
  ];

  return usePart(
    handle,
    "root",
    () => ({ ...element, children: content }),
    local.render,
  );
}
