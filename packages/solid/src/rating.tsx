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
import { ratingPrimitive } from "@bevelo/core/primitives/rating";
import type { PrimitiveRatingApi, PrimitiveRatingOptions } from "@bevelo/core/primitives/rating";
import type { RatingStarState } from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";

const STAR = "\u2605";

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
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<Record<string, unknown>>;
  /** Each star's content: a glyph, or a function of the star's view. */
  star?: string | ((star: RatingStarView) => JSX.Element);
  /** Receives the rating's api (`setValue`, `preview`, `focus`, ...) while mounted. */
  controller?: Controller<RatingApi>;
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
  "render",
  "star",
  "controller",
] as const;

/** One star, as the `star` function receives it. */
export interface RatingStarView {
  readonly index: number;
  readonly value: number;
  readonly state: RatingStarState;
  readonly highlighted: boolean;
}

/** The imperative surface a controller carries. */
// A controller reaches the api through method calls only, so the primitive's
// `value` and `previewed` getters are not part of it; `getValue` reads the value.
export type RatingApi = {
  /** Sets the value the way a click does; null clears it. */
  setValue(value: number | null): void;
  preview(index: number | null): void;
  getValue(): number;
  /** Focuses the slider. */
  focus(): void;
};

/** A controller for a `Rating`: its api, once the rating is mounted. */
export function createRatingController(): Controller<RatingApi> {
  return createController<RatingApi>();
}

/** One star: the button (or the picture, when read-only) and its glyph. */
function RatingStarNode(props: {
  readonly handle: RatingHandle;
  readonly index: number;
  readonly readOnly: boolean;
  readonly star: string | ((star: RatingStarView) => JSX.Element) | undefined;
}): JSX.Element {
  const options = {
    get index(): number {
      return props.index;
    },
    get tag(): string {
      return props.readOnly ? "span" : "button";
    },
  };
  return usePart(
    props.handle,
    "star",
    () => {
      const star = props.star;
      if (typeof star !== "function") return { children: star ?? STAR };
      const view = props.handle.part("star", { index: props.index })?.state as RatingStarView | undefined;
      return { children: view === undefined ? STAR : star(view) };
    },
    undefined,
    options,
  );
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
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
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

  let root: HTMLElement | undefined;
  const kernel = handle.api as PrimitiveRatingApi;
  useControllerAttach(local.controller, {
    setValue: (next: number | null) => kernel.setValue(next ?? 0),
    preview: (index: number | null) => kernel.preview(index),
    getValue: () => kernel.value,
    focus: () => root?.focus(),
  });

  // Built once: the stars follow the value through their own parts, so the
  // element tree does not need rebuilding on every notify.
  const content = [
    <For each={stars()}>
      {(index) => (
        <RatingStarNode
          handle={handle as unknown as RatingHandle}
          index={index}
          readOnly={state().readOnly === true}
          star={local.star}
        />
      )}
    </For>,
    input,
  ];

  return usePart(
    handle,
    "root",
    () => ({
      ...element,
      ref: (node: HTMLElement) => {
        root = node;
        const host = (element as { ref?: unknown }).ref;
        if (typeof host === "function") (host as (value: HTMLElement) => void)(node);
      },
      children: content,
    }),
    local.render,
  );
}
