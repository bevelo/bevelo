/**
 * @stable
 */
import { createElement, Fragment, type CSSProperties, type ReactNode, type Ref } from "react";
import { checkboxGroupPrimitive } from "@ui-kit/core";
import type { CheckboxGroupItem } from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

// The headless path for a checkbox group.
//
// The primitive owns the set (item order, deduplication, the controlled value
// and the uncontrolled copy), the tab stop (`activeId`), and the movement model
// (`stepActive`/`edgeActive`, which skip disabled boxes and clamp at the ends).
// It also owns Space, because a `span[role=checkbox]` has no native activation.
//
// What stays here is exactly the DOM the kernel cannot have: after an arrow,
// Home or End the primitive has already moved `activeId`, and this wrapper
// focuses the control whose `data-value` is the new id. The tab stop itself is
// written by the primitive on every control, so the engine and the renderer no
// longer fight over `tabindex`.
//
// Each row is its own component because the parts are addressed by item index:
// calling `usePart` once per item in the group's body would break the rules of
// hooks as soon as the item list changes length.

/** The control's part state, as a render function sees it. */
interface CheckboxGroupControlState {
  readonly id: string;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly state: "checked" | "unchecked";
}

export type CheckboxGroupProps = {
  /** The host's chosen ids. A present value makes the group controlled. */
  value?: readonly string[];
  /** What is chosen when the host does not control it. */
  defaultValue?: readonly string[];
  /** Accessible name of the group. */
  label?: string;
  /** The boxes, in render order. The reported list follows this order. */
  items?: readonly CheckboxGroupItem[];
  orientation?: "horizontal" | "vertical";
  disabled?: boolean;
  onChange?: (ids: string[]) => void;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: (ids: string[]) => void;
  id?: string;
  className?: string;
  style?: CSSProperties;
  /** Replace the group element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<Record<string, unknown>>, Record<string, unknown>>;
  /** The group element. */
  ref?: Ref<HTMLElement>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type GroupHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

/** One box: the row, its control, the mark and the two text slots. */
function CheckboxGroupRow(props: {
  readonly handle: GroupHandle;
  readonly index: number;
  readonly item: CheckboxGroupItem;
}): ReactNode {
  const { handle, index, item } = props;
  const address = { index };
  const mark = usePart(handle, "indicator", {}, undefined, address);
  const control = usePart<CheckboxGroupControlState>(
    handle,
    "checkbox",
    {
      children: mark,
    },
    undefined,
    address,
  );
  const text = usePart(handle, "label", { children: item.label }, undefined, address);
  const description = usePart(
    handle,
    "description",
    item.description === undefined || item.description === ""
      ? {}
      : { children: item.description },
    undefined,
    address,
  );
  return usePart<Record<string, unknown>>(
    handle,
    "item",
    { children: createElement(Fragment, null, control, text, description) },
    undefined,
    address,
  );
}

export function CheckboxGroup(props: CheckboxGroupProps): ReactNode {
  const {
    value,
    defaultValue,
    label = "",
    items = [],
    orientation = "vertical",
    disabled = false,
    onChange,
    onValueChange,
    className,
    style,
    render,
    ref: hostRef,
    ...element
  } = props;

  const handle = usePrimitive(checkboxGroupPrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(defaultValue === undefined ? {} : { defaultValue }),
    label,
    items,
    orientation,
    disabled,
    ...(onChange === undefined ? {} : { onChange }),
    ...(onValueChange === undefined ? {} : { onValueChange }),
  });

  const rows = items.map((item, index) =>
    createElement(CheckboxGroupRow, {
      key: item.id,
      handle: handle as unknown as GroupHandle,
      index,
      item,
    }),
  );

  return usePart<Record<string, unknown>>(
    handle as never,
    "root",
    { ...element, className, style, ...(hostRef === undefined ? {} : { ref: hostRef }), children: rows },
    render,
  );
}

export { CheckboxGroupRoot, CheckboxGroupIndicator, CheckboxGroupCheckbox, CheckboxGroupGroup } from "./checkbox-group-parts";
export type { CheckboxGroupRootProps } from "./checkbox-group-parts";
