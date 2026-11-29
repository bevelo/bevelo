/**
 * @stable
 */
import { createElement, Fragment } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import type { ToggleGroupItem } from "@ui-kit/core";
import { toggleGroupPrimitive } from "@ui-kit/core/primitives/toggle-group";
import type {
  PrimitiveToggleGroupApi,
  PrimitiveToggleGroupOptions,
  PrimitiveToggleGroupState,
} from "@ui-kit/core/primitives/toggle-group";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

// The headless path for a toggle group.
//
// The primitive owns the pressed set (controlled and uncontrolled, the single-mode
// rule, the report), the tab stop and the movement model (arrows move focus without
// changing a value, Home/End, disabled skipping). This wrapper owns every element:
// the group, its buttons and their icons. It moves DOM focus after the primitive has
// moved the tab stop.
//
// The primitive reads the horizontal arrows left to right. The component this
// replaces swapped them under dir=rtl, so the wrapper keeps that swap: it handles the
// key in the capture phase, before the button's own handler runs.

/** Props for `ToggleGroup`. */
export type ToggleGroupProps = {
  /** The host's pressed values. A present value makes the group controlled. */
  value?: readonly string[] | undefined;
  /** What is pressed when the host does not control it. */
  defaultValue?: readonly string[] | undefined;
  /** Whether one value or a set may be pressed. */
  type?: "single" | "multiple" | undefined;
  /** Axis of the group, which decides which arrow keys move. */
  orientation?: "horizontal" | "vertical" | undefined;
  /** Disables every button at once. */
  disabled?: boolean | undefined;
  /** Accessible name of the group. */
  label?: string | undefined;
  /** The group's own id. Nothing is generated when it is absent. */
  id?: string | undefined;
  /** The buttons, in render order. */
  items?: readonly ToggleGroupItem[] | undefined;
  /** Reports the next pressed list; the host owns what follows. */
  onChange?: ((values: string[]) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ((values: string[]) => void) | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the group element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  /** The group element. */
  ref?: Ref<HTMLElement> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type ToggleHandle = HeadlessHandle<
  PrimitiveToggleGroupOptions,
  PrimitiveToggleGroupState,
  PrimitiveToggleGroupApi
>;

const NO_ITEMS: readonly ToggleGroupItem[] = [];
const NO_VALUES: readonly string[] = [];

/** One button and its optional icon, as the primitive describes them for this index. */
function ToggleRow(props: {
  readonly handle: ToggleHandle;
  readonly index: number;
  readonly item: ToggleGroupItem;
}): ReactNode {
  const { handle, index, item } = props;
  // Every part is called unconditionally: the icon is `when`-gated in the primitive,
  // and an icon appearing later must not change the hook order.
  const icon = usePart(
    handle as never,
    "icon",
    item.icon === undefined || item.icon.length === 0 ? {} : { children: descriptionNodes(item.icon) },
    undefined,
    { index },
  );
  return usePart(
    handle as never,
    "toggle",
    { children: createElement(Fragment, null, icon, item.label) },
    undefined,
    { index },
  );
}

export function ToggleGroup(props: ToggleGroupProps): ReactElement {
  const {
    value,
    defaultValue,
    type = "single",
    orientation = "horizontal",
    disabled = false,
    label = "",
    id,
    items = NO_ITEMS,
    onChange,
    onValueChange,
    className,
    style,
    render,
    ref,
    ...element
  } = props;

  const handle = usePrimitive(toggleGroupPrimitive, {
    ...(value === undefined ? {} : { value }),
    defaultValue: defaultValue ?? NO_VALUES,
    type,
    orientation,
    disabled,
    items,
    label,
    ...(id === undefined ? {} : { id }),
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
        createElement(ToggleRow, { key: item.value, handle, index, item }),
      ),
    },
    render as never,
  ) as ReactElement;
}

ToggleGroup.displayName = "toggle-group";

export { ToggleGroupRoot, ToggleGroupIcon, ToggleGroupToggle, ToggleGroupGroup } from "./toggle-group-parts";
export type { ToggleGroupRootProps } from "./toggle-group-parts";
