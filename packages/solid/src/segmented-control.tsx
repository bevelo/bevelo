// The Solid adapter for the segmented-control primitive.
//
// The primitive owns the choice (controlled and uncontrolled, the report), the tab
// stop, the movement model (arrows that select, Home/End, wrap, skipping disabled
// segments, the reading direction) and every attribute and listener. Solid owns every
// element, and the one thing a DOM-free kernel cannot do: after the primitive has
// moved the tab stop, this wrapper moves DOM focus to the segment that names it.
//
// `value` is controlled when the host supplies it. `onChange` is reported
// once per gesture.
//
// @stable — follows semver.

import { For, Show, onCleanup, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { bindSegmentedIndicator } from "@bevelo/core";
import type { ChangeDetails } from "@bevelo/core";
import { segmentedControlPrimitive } from "@bevelo/core/primitives/segmented-control";
import type {
  PrimitiveSegmentedControlApi,
  PrimitiveSegmentedControlItem,
  PrimitiveSegmentedControlOptions,
  PrimitiveSegmentedControlState,
  SegmentedControlChangeReason,
} from "@bevelo/core/primitives/segmented-control";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender, PartOptions } from "./headless";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";

/**
 * The imperative half of a `SegmentedControl`: the primitive's api plus
 * `setValue`, which selects through the same path a click takes (an empty or
 * null value selects nothing).
 */
export type SegmentedControlApi = PrimitiveSegmentedControlApi & {
  setValue(value: string | null): void;
};

/**
 * The sliding indicator: a decoration under the checked segment, measured by
 * the shared binding into `--segmented-control-indicator-*` custom properties.
 * Place it inside a composed group, or set `indicator` on the whole component.
 */
export function SegmentedControlIndicator(props: JSX.HTMLAttributes<HTMLSpanElement>): JSX.Element {
  return (
    <span
      {...props}
      ref={(element) => onCleanup(bindSegmentedIndicator(element))}
      data-slot="segmented-control-indicator"
      data-part="indicator"
      aria-hidden="true"
    />
  );
}

/** A controller for a `SegmentedControl`: its api, once the group is mounted. */
export function createSegmentedControlController(): Controller<SegmentedControlApi> {
  return createController<SegmentedControlApi>();
}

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
  /** Form field name; with one, the checked value renders a hidden input. */
  name?: string;
  /** The new selection and why it changed; `details.cancel()` refuses it. */
  onChange?:
    | ((value: string, details: ChangeDetails<SegmentedControlChangeReason>) => void)
    | undefined;
  /** Receives the component's api while mounted. */
  controller?: Controller<SegmentedControlApi>;
  /** Renders the measured sliding indicator after the segments. */
  indicator?: boolean;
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
  "name",
  "onChange",
  "render",
  "controller",
  "indicator",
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
    name: local.name ?? "",
    ...(local.value === undefined ? {} : { value: local.value }),
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
  });

  const handle = usePrimitive(segmentedControlPrimitive, options);
  const api: SegmentedControlApi = Object.assign(Object.create(handle.api) as PrimitiveSegmentedControlApi, {
    setValue: (next: string | null) => handle.api.select(next ?? ""),
  });
  useControllerAttach(local.controller, api);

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
      children: [
        rows,
        <Show when={local.indicator === true}>
          <SegmentedControlIndicator />
        </Show>,
        // The hidden input a named control submits; nothing without a name.
        usePart(handle, "input", () => ({})),
      ],
    }),
    local.render,
  );
}
