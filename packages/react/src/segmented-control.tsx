/**
 * @stable
 */
import { createElement } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { segmentedControlPrimitive } from "@ui-kit/core/primitives/segmented-control";
import type {
  PrimitiveSegmentedControlApi,
  PrimitiveSegmentedControlItem,
  PrimitiveSegmentedControlOptions,
  PrimitiveSegmentedControlState,
} from "@ui-kit/core/primitives/segmented-control";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

// The headless path for a segmented control.
//
// The primitive owns the choice (controlled and uncontrolled), the tab stop, the
// wrapping arrows that select, Home/End, the disabled skipping and the report. This
// wrapper owns every element: the group and its segment buttons. It moves DOM focus
// after the primitive has moved the tab stop, which a DOM-free kernel cannot do.
//
// `onChange` is the canonical name; the older `onValueChange` is folded by the kernel,
// so a host writes either and gets one call per gesture.

/** Props for `SegmentedControl`. */
export type SegmentedControlProps = {
  /** The selected value when controlled; leave undefined to let the control own it. */
  value?: string | undefined;
  /** The starting value when uncontrolled. */
  defaultValue?: string | undefined;
  disabled?: boolean | undefined;
  orientation?: "horizontal" | "vertical" | undefined;
  /** Accessible name of the group. */
  label?: string | undefined;
  /** The segments, in render order. */
  items?: readonly PrimitiveSegmentedControlItem[] | undefined;
  /** Reports a new selection. */
  onChange?: ((value: string) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ((value: string) => void) | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the group element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  /** The group element. */
  ref?: Ref<HTMLElement> | { current: unknown } | null | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type SegmentedHandle = HeadlessHandle<
  PrimitiveSegmentedControlOptions,
  PrimitiveSegmentedControlState,
  PrimitiveSegmentedControlApi
>;

/** The empty item list. A shared constant, so a missing prop is not a new array per render. */
const NO_ITEMS: readonly PrimitiveSegmentedControlItem[] = [];

/** One segment: the radio button the primitive describes for this index. */
function SegmentedRow(props: {
  readonly handle: SegmentedHandle;
  readonly index: number;
  readonly item: PrimitiveSegmentedControlItem;
}): ReactNode {
  const { handle, index, item } = props;
  return usePart(handle as never, "control-item", { children: item.label }, undefined, { index });
}

export function SegmentedControl(props: SegmentedControlProps): ReactElement {
  const {
    value,
    defaultValue,
    disabled = false,
    orientation = "horizontal",
    label = "",
    items = NO_ITEMS,
    onChange,
    onValueChange,
    className,
    style,
    render,
    ref,
    ...element
  } = props;

  const handle = usePrimitive(segmentedControlPrimitive, {
    ...(value === undefined ? {} : { value }),
    defaultValue: defaultValue ?? "",
    disabled,
    orientation,
    label,
    items,
    ...(onChange === undefined ? {} : { onChange }),
    ...(onValueChange === undefined ? {} : { onValueChange }),
  });

  return usePart(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: items.map((item, index) =>
        createElement(SegmentedRow, { key: item.value, handle, index, item }),
      ),
    },
    render as never,
  ) as ReactElement;
}

SegmentedControl.displayName = "segmented-control";

export { SegmentedControlRoot, SegmentedControlControlItem, SegmentedControlControl } from "./segmented-control-parts";
export type { SegmentedControlRootProps } from "./segmented-control-parts";
