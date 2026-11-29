// Steps: where the user is in a sequence.
//
// The sequence is data (`items`, `current`), because older/current/upcoming are
// derived from the position rather than stored beside it. A step is a button
// only while `onSelect` is passed, which is the one event the component emits;
// the primitive reports that mode and the step's attributes, and this wrapper
// picks the tag and places the number, the label and the description.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { createElement, Fragment } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { stepsPrimitive } from "@ui-kit/core";
import type { PrimitiveOptions, StepItem } from "@ui-kit/core";
import { hostChannelProps } from "./host-channels";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

/** The props `Steps` takes. */
export type StepsProps = {
  items?: readonly StepItem[] | undefined;
  /** The id of the step the user is on. */
  current?: string | undefined;
  orientation?: "horizontal" | "vertical" | undefined;
  /** The list's accessible name. */
  label?: string | undefined;
  /** Makes every step a button; the host decides whether it may be pressed. */
  onSelect?: ((id: string) => void) | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  ref?: Ref<HTMLElement> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
};

const NO_ITEMS: readonly StepItem[] = [];

interface RowProps {
  readonly handle: HeadlessHandle<PrimitiveOptions, unknown, unknown>;
  readonly item: StepItem;
  readonly index: number;
  readonly interactive: boolean;
}

/**
 * One step.
 *
 * Its own component because the number of steps changes with the data: a loop of
 * `usePart` calls in the parent would change the parent's hook count with it.
 */
function StepsRow(props: RowProps): ReactNode {
  const { handle, item, index, interactive } = props;
  const indicator = usePart(
    handle,
    "indicator",
    { children: String(index + 1) },
    undefined,
    { index },
  );
  const label = usePart(handle, "label", { children: item.label }, undefined, { index });
  const description = usePart(
    handle,
    "description",
    { children: item.description },
    undefined,
    { index },
  );
  const labels = usePart(
    handle,
    "labels",
    { children: createElement(Fragment, null, label, description) },
    undefined,
    { index },
  );
  const step = usePart(
    handle,
    "step",
    { children: createElement(Fragment, null, indicator, labels) },
    undefined,
    {
      index,
      // A div on its own: a step that cannot be skipped to is not a control.
      tag: interactive ? "button" : "div",
    },
  );
  return usePart(handle, "item", { children: step }, undefined, { index });
}

/**
 * A sequence as an ordered list.
 *
 * The list is an `<ol>`; each step is an `<li>` holding either a `<button>` (the
 * host can be told) or a plain element, with `aria-current="step"` naming where
 * the user is.
 */
export function Steps(props: StepsProps): ReactNode {
  const record = props as unknown as Record<string, unknown>;
  const items = props.items ?? NO_ITEMS;
  const handle = usePrimitive(stepsPrimitive, {
    items,
    current: props.current ?? "",
    orientation: props.orientation ?? "horizontal",
    label: props.label ?? "Steps",
    ...(props.onSelect === undefined ? {} : { onSelect: props.onSelect }),
  });
  const capture = props.ref;
  const interactive = props.onSelect !== undefined;
  const list = usePart(handle as never, "list", {
    children: items.map((item, index) =>
      createElement(StepsRow, {
        key: item.id,
        handle: handle as unknown as HeadlessHandle<PrimitiveOptions, unknown, unknown>,
        item,
        index,
        interactive,
      }),
    ),
  });
  return usePart(
    handle as never,
    "root",
    {
      ...hostChannelProps(record),
      ref: capture,
      children: list,
    },
    props.render as never,
  );
}

export {
  StepsDescription,
  StepsIndicator,
  StepsLabel,
  StepsLabels,
  StepsStep,
} from "./steps-parts";
export type { StepsRootProps } from "./steps-parts";
