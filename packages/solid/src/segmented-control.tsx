// The Solid adapter for the segmented-control primitive.
//
// The primitive owns the choice (controlled and uncontrolled, the report), the tab
// stop, the movement model (arrows that select, Home/End, wrap, skipping disabled
// segments, the reading direction) and every attribute and listener. Solid owns every
// element, and the one thing a DOM-free kernel cannot do: after the primitive has
// moved the tab stop, this wrapper moves DOM focus to the segment that names it.
//
// `value` is controlled when the host supplies it. `onChange`, and the older
// `onValueChange` the kernel folds onto it, is reported once per gesture.
//
// @stable — follows semver.

import { For, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { segmentedControlPrimitive } from "@bevelo/core/primitives/segmented-control";
import type {
  PrimitiveSegmentedControlApi,
  PrimitiveSegmentedControlItem,
  PrimitiveSegmentedControlOptions,
  PrimitiveSegmentedControlState,
} from "@bevelo/core/primitives/segmented-control";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender, PartOptions } from "./headless";

/** The props a segmented control takes. */
export type SegmentedControlProps = {
  /** The selected value when controlled; leave undefined to let the control own it. */
  value?: string | undefined;
  /** The starting value when uncontrolled. */
  defaultValue?: string;
  /** Disables the whole control. */
  disabled?: boolean;
  orientation?: "horizontal" | "vertical";
  /** Accessible name of the group. */
  label?: string;
  /** The segments, in render order. */
  items?: readonly PrimitiveSegmentedControlItem[];
  /** Reports a new selection. */
  onChange?: ((value: string) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ((value: string) => void) | undefined;
  /** Replace the group element. It receives the part's props and state. */
  render?: HeadlessPartRender<PrimitiveSegmentedControlState>;
  /** The group element. */
  ref?: unknown;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type SegmentedHandle = HeadlessHandle<
  PrimitiveSegmentedControlOptions,
  PrimitiveSegmentedControlState,
  PrimitiveSegmentedControlApi
>;

const OPTION_KEYS = [
  "value",
  "defaultValue",
  "disabled",
  "orientation",
  "label",
  "items",
  "onChange",
  "onValueChange",
  "render",
] as const;

const NO_ITEMS: readonly PrimitiveSegmentedControlItem[] = [];

/** One segment: the button the primitive describes at this position. */
function SegmentRow(props: {
  readonly handle: SegmentedHandle;
  readonly index: number;
  readonly item: PrimitiveSegmentedControlItem;
}): JSX.Element {
  // A getter, so the address follows the segment when a reorder moves it.
  const address: PartOptions = {
    get index() {
      return props.index;
    },
  };
  return usePart(
    props.handle,
    "control-item",
    () => ({ children: props.item.label }),
    undefined,
    address,
  );
}

/** The segmented control: one checked segment, one tab stop, arrows that select. */
export function SegmentedControl(props: SegmentedControlProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  // A function, not an object: the adapter reads it inside its update effect, so each
  // prop read here is tracked and a changed option reaches the primitive.
  const options = (): Partial<PrimitiveSegmentedControlOptions> => ({
    defaultValue: local.defaultValue ?? "",
    disabled: local.disabled === true,
    orientation: local.orientation ?? "horizontal",
    label: local.label ?? "",
    items: local.items ?? NO_ITEMS,
    ...(local.value === undefined ? {} : { value: local.value }),
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onValueChange === undefined ? {} : { onValueChange: local.onValueChange }),
  });

  const handle = usePrimitive(segmentedControlPrimitive, options);

  // Built once: `For` follows the item list, and rebuilding the rows on every notify
  // would move the focused segment's element.
  const rows = (
    <For each={local.items ?? NO_ITEMS}>
      {(item, index) => <SegmentRow handle={handle} index={index()} item={item} />}
    </For>
  );

  return usePart<PrimitiveSegmentedControlState>(
    handle,
    "root",
    () => ({
      ...element,
      children: rows,
    }),
    local.render,
  );
}
