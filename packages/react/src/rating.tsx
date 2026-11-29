/**
 * @stable
 */
import { Fragment, createElement } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { ratingStarFractionForPress, ratingStarIndexForInput } from "@ui-kit/dom";
import { ratingPrimitive } from "@ui-kit/core/primitives/rating";
import type { PrimitiveRatingOptions } from "@ui-kit/core/primitives/rating";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

// The headless path for a rating.
//
// The primitive owns the value (a hybrid: a host write takes over the next
// render, a click writes the primitive's copy), the star states, the half-star
// grid, the keyboard model and the pointer preview. This wrapper places the
// root, one star per star and the hidden form carrier.
//
// The star glyph is the component's own content, which the kernel cannot render
// (it has no children): the wrapper puts it inside each star part. The star's
// tag follows the mode — a button around it normally, a span when `readOnly`,
// because the slider already announces the value and a read-only star is only
// its picture.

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
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  /** The root element (role="slider"). */
  ref?: Ref<HTMLElement> | { current: HTMLElement | null } | null;
  id?: string;
  className?: string;
  style?: CSSProperties;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type RatingHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

/** The primitive options for a props object, controlled names only when given. */
function ratingOptions(props: RatingProps): Partial<PrimitiveRatingOptions> {
  return {
    value: props.value ?? 0,
    max: props.max ?? 5,
    readOnly: props.readOnly === true,
    disabled: props.disabled === true,
    allowHalf: props.allowHalf === true,
    label: props.label ?? "Rating",
    name: props.name ?? "",
    starIndexForInput: ratingStarIndexForInput,
    starFractionForPress: ratingStarFractionForPress,
    ...(props.onChange === undefined ? {} : { onChange: props.onChange }),
    ...(props.onValueChange === undefined ? {} : { onValueChange: props.onValueChange }),
  };
}

/** One star: the button (or the picture, when read-only) and its glyph. */
function RatingStarNode(props: {
  readonly handle: RatingHandle;
  readonly index: number;
  readonly readOnly: boolean;
}): ReactNode {
  return usePart(
    props.handle,
    "star",
    { children: STAR },
    undefined,
    props.readOnly ? { index: props.index, tag: "span" } : { index: props.index },
  );
}

export function Rating(props: RatingProps): ReactElement {
  const {
    value: _value,
    max: _max,
    readOnly: _readOnly,
    disabled: _disabled,
    allowHalf: _allowHalf,
    label: _label,
    name: _name,
    onChange: _onChange,
    onValueChange: _onValueChange,
    render,
    ref: hostRef,
    ...element
  } = props;

  const handle = usePrimitive(ratingPrimitive, ratingOptions(props));
  const state = handle.state as {
    readonly max: number;
    readonly readOnly: boolean;
  };

  const stars: ReactNode[] = [];
  for (let index = 0; index < state.max; index += 1) {
    stars.push(
      createElement(RatingStarNode, {
        key: "star:" + index,
        handle: handle as unknown as RatingHandle,
        index,
        readOnly: state.readOnly === true,
      }),
    );
  }

  const input = usePart(handle, "input");

  return usePart(
    handle,
    "root",
    {
      ...element,
      ref: hostRef,
      children: createElement(Fragment, null, ...stars, input),
    },
    render as never,
  ) as ReactElement;
}

Rating.displayName = "rating";

export {
  RatingStar,
} from "./rating-parts";
export type { RatingRootProps } from "./rating-parts";
