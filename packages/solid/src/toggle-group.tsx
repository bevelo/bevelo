// The Solid adapter for the toggle-group primitive.
//
// The primitive owns the pressed set (controlled and uncontrolled, normalised to one
// value in `single` mode), the tab stop, the movement model (arrows move focus and
// never change a value; they clamp at the ends) and every attribute and listener.
// Solid owns every element, and the two things a DOM-free kernel cannot do are here:
//
// - after the primitive has moved the tab stop, this wrapper moves DOM focus to the
//   button that names it;
// - the primitive leaves the horizontal arrows left-to-right. In a right-to-left
//   reading direction this wrapper swaps that pair, in the capture phase, so the
//   primitive never sees the key and the arrow moves the way the reader expects.
//
// A single-select toggle group is not a radio group: the buttons are `aria-pressed`
// toggles, and pressing the pressed one again releases it.
//
// @stable — follows semver.

import { For, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { toggleGroupPrimitive } from "@ui-kit/core/primitives/toggle-group";
import type {
  PrimitiveToggleGroupApi,
  PrimitiveToggleGroupItem,
  PrimitiveToggleGroupOptions,
  PrimitiveToggleGroupState,
} from "@ui-kit/core/primitives/toggle-group";
import { renderDescriptionChildren } from "./description-content";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender, PartOptions } from "./headless";

/** The props a toggle group takes. */
export type ToggleGroupProps = {
  /** The host's pressed values. A present value makes the group controlled. */
  value?: readonly string[] | undefined;
  /** What is pressed when the host does not control it. */
  defaultValue?: readonly string[];
  /** Whether one value or a set may be pressed. */
  type?: "single" | "multiple";
  /** Axis of the group, which decides which arrow keys move. */
  orientation?: "horizontal" | "vertical";
  /** Disables every button at once. */
  disabled?: boolean;
  /** The buttons, in render order. */
  items?: readonly PrimitiveToggleGroupItem[];
  /** Accessible name of the group. */
  label?: string;
  /** The group's own id, for a stable id in server-rendered output. */
  id?: string;
  /** Reports the next pressed list; the host owns what follows. */
  onChange?: ((values: string[]) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ((values: string[]) => void) | undefined;
  /** Replace the group element. It receives the part's props and state. */
  render?: HeadlessPartRender<PrimitiveToggleGroupState>;
  /** The group element. */
  ref?: unknown;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type ToggleHandle = HeadlessHandle<
  PrimitiveToggleGroupOptions,
  PrimitiveToggleGroupState,
  PrimitiveToggleGroupApi
>;

const OPTION_KEYS = [
  "value",
  "defaultValue",
  "type",
  "orientation",
  "disabled",
  "items",
  "label",
  "id",
  "onChange",
  "onValueChange",
  "render",
] as const;

const NO_VALUES: readonly string[] = [];
const NO_ITEMS: readonly PrimitiveToggleGroupItem[] = [];

/** One button: its optional icon slot and its label. */
function ToggleRow(props: {
  readonly handle: ToggleHandle;
  readonly index: number;
  readonly item: PrimitiveToggleGroupItem;
}): JSX.Element {
  // A getter, so the address follows the button when a reorder moves it.
  const address: PartOptions = {
    get index() {
      return props.index;
    },
  };
  // Built once for this row, not inside the props accessor: the accessor is read on
  // every state change, and a description tree built there would be rebuilt each time.
  const iconNodes =
    props.item.icon === undefined ? undefined : renderDescriptionChildren(props.item.icon);
  const icon = usePart(
    props.handle,
    "icon",
    () => ({ children: iconNodes }),
    undefined,
    address,
  );
  return usePart(
    props.handle,
    "toggle",
    () => ({
      children: [icon, props.item.label],
    }),
    undefined,
    address,
  );
}

/** A row of toggles with one tab stop and a set of pressed values. */
export function ToggleGroup(props: ToggleGroupProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  // A function, not an object: each prop read here is tracked by the update effect.
  const options = (): Partial<PrimitiveToggleGroupOptions> => ({
    defaultValue: local.defaultValue ?? NO_VALUES,
    type: local.type ?? "single",
    orientation: local.orientation ?? "horizontal",
    disabled: local.disabled === true,
    label: local.label ?? "",
    id: local.id ?? "",
    items: local.items ?? NO_ITEMS,
    ...(local.value === undefined ? {} : { value: local.value }),
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onValueChange === undefined ? {} : { onValueChange: local.onValueChange }),
  });

  const handle = usePrimitive(toggleGroupPrimitive, options);

  // Built once: `For` follows the item list, so a rebuild never moves a focused button.
  const rows = (
    <For each={local.items ?? NO_ITEMS}>
      {(item, index) => <ToggleRow handle={handle} index={index()} item={item} />}
    </For>
  );

  return usePart<PrimitiveToggleGroupState>(
    handle,
    "root",
    () => ({
      ...element,
      children: rows,
    }),
    local.render,
  );
}
