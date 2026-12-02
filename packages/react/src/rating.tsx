/**
 * @stable
 */
import { Children, cloneElement, createContext, Fragment, createElement, isValidElement, useContext, useMemo } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { ratingPrimitive } from "@bevelo/core/primitives/rating";
import type { PrimitiveRatingApi, PrimitiveRatingOptions } from "@bevelo/core/primitives/rating";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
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
export type RatingApi = {
  readonly value: number;
  readonly previewed: number | null;
  setValue(value: number | null): void;
  preview(index: number | null): void;
  getValue(): number;
  focus(): void;
};

export type RatingProps = {
  /** The current value; 0 or null means unrated. */
  value?: number | null;
  /** Initial value when uncontrolled. */
  defaultValue?: number;
  max?: number;
  /** Shows the value but refuses every change. */
  readOnly?: boolean;
  /** Refuses every change and leaves the tab order. */
  disabled?: boolean;
  allowHalf?: boolean;
  /** Optional step size; 0.5 enables half-star rating. */
  step?: number;
  /** Allows clicking the active value to clear it. */
  deselectable?: boolean;
  /** Form validation required state. */
  required?: boolean;
  /** Custom accessible value text formatter. */
  getValueLabel?: (value: number, max: number) => string;
  /** Accessible name of the slider. */
  label?: string;
  /** Form field name; when present a hidden input submits the rating. */
  name?: string;
  controller?: Controller<RatingApi> | undefined;
  /** The new value, after the component accepted it. */
  onChange?: ((value: number) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ((value: number) => void) | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  children?: ReactNode;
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
  const ariaLabel = typeof props["aria-label"] === "string" ? props["aria-label"] : undefined;
  return {
    value: props.value ?? props.defaultValue ?? 0,
    max: props.max ?? 5,
    readOnly: props.readOnly === true,
    disabled: props.disabled === true,
    allowHalf: props.allowHalf === true || props.step === 0.5,
    label: props.label ?? ariaLabel ?? "Rating",
    name: props.name ?? "",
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

const RatingCompoundContext = createContext<{ readonly handle: RatingHandle; readonly readOnly: boolean } | null>(null);

function normalizeRatingChildren(children: ReactNode, max: number): ReactNode {
  const items = Children.toArray(children);
  if (items.length === 1 && isValidElement(items[0]) && items[0].type === RatingItem) {
    const itemProps = items[0].props as { readonly value?: number };
    if (itemProps.value === undefined) {
      return Array.from({ length: max }, (_, index) =>
        cloneElement(items[0] as ReactElement<{ value?: number }>, {
          key: `star:${index}`,
          value: index + 1,
        }),
      );
    }
  }
  let autoIndex = 0;
  return Children.map(children, (child) => {
    if (!isValidElement(child) || child.type !== RatingItem) {
      return child;
    }
    const current = child.props as { readonly value?: number };
    const nextValue = current.value ?? autoIndex + 1;
    autoIndex += 1;
    return current.value === undefined
      ? cloneElement(child as ReactElement<{ value?: number }>, { value: nextValue })
      : child;
  });
}

export function Rating(props: RatingProps): ReactElement {
  const {
    value: _value,
    defaultValue: _defaultValue,
    max: _max,
    readOnly: _readOnly,
    disabled: _disabled,
    allowHalf: _allowHalf,
    step: _step,
    deselectable: _deselectable,
    required: _required,
    getValueLabel: _getValueLabel,
    label: _label,
    name: _name,
    onChange: _onChange,
    onValueChange: _onValueChange,
    controller,
    children,
    render,
    ref: hostRef,
    ...element
  } = props;

  const handle = usePrimitive(ratingPrimitive, ratingOptions(props));
  const kernel = handle.api as PrimitiveRatingApi;
  const controllerApi = useMemo<RatingApi>(
    () => ({
      get value() {
        return kernel.value;
      },
      get previewed() {
        return kernel.previewed;
      },
      setValue: (next) => kernel.setValue(next ?? 0),
      preview: (index) => kernel.preview(index),
      getValue: () => kernel.value,
      focus: () => {},
    }),
    [kernel],
  );
  useControllerAttach(controller, controllerApi);
  const state = handle.state as {
    readonly max: number;
    readonly readOnly: boolean;
  };
  const input = usePart(handle, "input");

  if (children !== undefined) {
    const resolvedChildren = normalizeRatingChildren(children, state.max);
    return createElement(
      RatingCompoundContext.Provider,
      { value: { handle: handle as unknown as RatingHandle, readOnly: state.readOnly === true } },
      usePart(
        handle,
        "root",
        {
          ...element,
          ref: hostRef,
          children: createElement(Fragment, null, resolvedChildren, input),
        },
        render as never,
      ) as ReactElement,
    );
  }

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

export function RatingItem({
  value,
  render,
  children,
  ...rest
}: ComponentPropsWithoutRef<"button"> & {
  readonly value?: number;
  readonly render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState>;
}): ReactNode {
  const ctx = useContext(RatingCompoundContext);
  const index = value === undefined ? 0 : Math.max(0, value - 1);
  if (ctx === null) {
    return createElement("button", { type: "button", "data-part": "star", ...rest }, children ?? STAR);
  }
  return usePart(
    ctx.handle,
    "star",
    { ...rest, children: children ?? STAR },
    render as never,
    ctx.readOnly ? { index, tag: "span" } : { index },
  );
}

/** Creates an imperative controller for a `Rating`. */
export function createRatingController(): Controller<RatingApi> {
  return createController<RatingApi>();
}

export {
  RatingStar,
} from "./rating-parts";
export type { RatingRootProps } from "./rating-parts";
