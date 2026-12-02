/**
 * @stable
 */
import { createElement, Fragment, useMemo, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { checkboxGroupPrimitive } from "@bevelo/core";
import type { CheckboxGroupItem } from "@bevelo/core";
import { CheckboxGroupScopeContext } from "./checkbox-group-context";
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
  /** Explicit member values for compound parent select-all checkboxes. */
  allValues?: readonly string[];
  name?: string;
  required?: boolean;
  controller?: unknown;
  orientation?: "horizontal" | "vertical";
  disabled?: boolean;
  onChange?: (ids: string[]) => void;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: (ids: string[]) => void;
  children?: ReactNode;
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
    allValues,
    name: _name,
    required: _required,
    controller: _controller,
    orientation = "vertical",
    disabled = false,
    onChange,
    onValueChange,
    children,
    className,
    style,
    render,
    ref: hostRef,
    ...element
  } = props;

  const [uncontrolledIds, setUncontrolledIds] = useState<readonly string[]>(() => defaultValue ?? []);
  const currentIds = value ?? uncontrolledIds;
  const knownAll = useMemo(() => allValues ?? [], [allValues]);

  const setGroupIds = (next: string[]): void => {
    if (disabled) return;
    if (value === undefined) {
      setUncontrolledIds(next);
    }
    onChange?.(next);
    onValueChange?.(next);
  };

  const scope = useMemo(
    () => ({
      isChecked: (id: string) => currentIds.includes(id),
      isParentChecked: () =>
        knownAll.length > 0 && knownAll.every((id) => currentIds.includes(id)),
      isParentIndeterminate: () => {
        if (knownAll.length === 0) return false;
        const count = knownAll.filter((id) => currentIds.includes(id)).length;
        return count > 0 && count < knownAll.length;
      },
      toggleValue: (id: string) => {
        const exists = currentIds.includes(id);
        const next = exists ? currentIds.filter((item) => item !== id) : [...currentIds, id];
        setGroupIds(next);
      },
      toggleAll: () => {
        if (knownAll.length === 0) return;
        const allSelected = knownAll.every((id) => currentIds.includes(id));
        setGroupIds(allSelected ? [] : [...knownAll]);
      },
      disabled,
    }),
    [currentIds, knownAll, disabled],
  );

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

  const rows =
    children !== undefined
      ? children
      : items.map((item, index) =>
          createElement(CheckboxGroupRow, {
            key: item.id,
            handle: handle as unknown as GroupHandle,
            index,
            item,
          }),
        );

  const root = usePart<Record<string, unknown>>(
    handle as never,
    "root",
    { ...element, className, style, ...(hostRef === undefined ? {} : { ref: hostRef }), children: rows },
    render,
  );

  if (children === undefined) {
    return root;
  }
  return createElement(CheckboxGroupScopeContext.Provider, { value: scope }, root);
}

export { CheckboxGroupRoot, CheckboxGroupIndicator, CheckboxGroupCheckbox, CheckboxGroupGroup } from "./checkbox-group-parts";
export type { CheckboxGroupRootProps } from "./checkbox-group-parts";
