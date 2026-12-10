/**
 * @stable
 */
import { createElement, Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { checkboxGroupPrimitive } from "@bevelo/core";
import type { ChangeDetails, CheckboxGroupChangeReason, CheckboxGroupItem } from "@bevelo/core";
import { CheckboxGroupScopeContext } from "./checkbox-group-context";
import { useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { mergeRefs } from "./primitive";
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
// written by the primitive on every control, so `tabindex` has one writer.
//
// Each row is its own component because the parts are addressed by item index:
// calling `usePart` once per item in the group's body would break the rules of
// hooks as soon as the item list changes length.

/** The controller a `CheckboxGroup` accepts. */
export interface CheckboxGroupControllerApi {
  /** The chosen ids, in item order. */
  getValue(): string[];
  /** Replaces the chosen ids. */
  setValue(
    value: readonly string[],
    details?: { readonly event?: Event | undefined },
  ): boolean;
  /** Toggles one box by id. */
  toggle(id: string, details?: { readonly event?: Event | undefined }): boolean;
  /** Moves focus to the group. */
  focus(): void;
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
  /** Form field name each checkbox inside the group submits under, unless it sets its own. */
  name?: string;
  orientation?: "horizontal" | "vertical";
  disabled?: boolean;
  /**
   * The form does not submit until one box is checked. The browser's validation
   * message shows, focus goes to the first enabled box, and the rule clears once
   * any box is checked. Form reset applies it again. It needs `Checkbox`
   * children: boxes drawn from `items` are not form controls.
   */
  required?: boolean;
  /** Reports the next chosen list and why. `details.cancel()` keeps the current one. */
  onValueChange?: (ids: string[], details: ChangeDetails<CheckboxGroupChangeReason>) => void;
  /** Bevelo's name for `onValueChange`. */
  onChange?: (ids: string[], details: ChangeDetails<CheckboxGroupChangeReason>) => void;
  /** Imperative controller handle. */
  controller?: Controller<CheckboxGroupControllerApi> | undefined;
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

const NO_ITEMS: readonly CheckboxGroupItem[] = [];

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
  const control = usePart(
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
  return usePart(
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
    items = NO_ITEMS,
    allValues,
    name,
    orientation = "vertical",
    disabled = false,
    required = false,
    onValueChange,
    onChange,
    controller,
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
  // The chosen values in the order `allValues` gives them.
  const inOrder = (ids: string[]): string[] =>
    knownAll.length === 0
      ? ids
      : [...knownAll.filter((id) => ids.includes(id)), ...ids.filter((id) => !knownAll.includes(id))];

  // A form reset returns a compound group to its default value. The reset
  // event comes before the form resets its own controls.
  const rootRef = useRef<HTMLElement | null>(null);
  const initialIds = useRef(defaultValue ?? []);
  useEffect(() => {
    const form = rootRef.current?.closest("form");
    if (children === undefined || form === null || form === undefined) {
      return undefined;
    }
    const onReset = (): void => {
      setTimeout(() => setUncontrolledIds(initialIds.current), 0);
    };
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [children === undefined]);

  const resolvedOnChange = onValueChange ?? onChange;
  const setGroupIds = (next: string[], details: ChangeDetails): void => {
    if (disabled) return;
    resolvedOnChange?.(next, details as ChangeDetails<CheckboxGroupChangeReason>);
    if (value === undefined && !details.canceled) {
      setUncontrolledIds(next);
    }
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
      toggleValue: (id: string, details: ChangeDetails) => {
        const exists = currentIds.includes(id);
        const next = exists ? currentIds.filter((item) => item !== id) : [...currentIds, id];
        setGroupIds(inOrder(next), details);
      },
      toggleAll: (details: ChangeDetails) => {
        if (knownAll.length === 0) return;
        const allSelected = knownAll.every((id) => currentIds.includes(id));
        setGroupIds(allSelected ? [] : [...knownAll], details);
      },
      disabled,
      name,
      required,
      hasChecked: currentIds.length > 0,
    }),
    [currentIds, knownAll, disabled, name, required],
  );

  const handle = usePrimitive(checkboxGroupPrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(defaultValue === undefined ? {} : { defaultValue }),
    label,
    items,
    orientation,
    disabled,
    ...(resolvedOnChange === undefined ? {} : { onChange: resolvedOnChange }),
  });
  useControllerAttach(controller, {
    getValue: () => handle.api.values(),
    setValue: (next, details) => {
      const current = handle.api.values();
      for (const id of next) {
        if (!current.includes(id)) {
          handle.api.toggle(id, details?.event);
        }
      }
      for (const id of current) {
        if (!next.includes(id)) {
          handle.api.toggle(id, details?.event);
        }
      }
      return true;
    },
    toggle: (id, details) => {
      handle.api.toggle(id, details?.event);
      return true;
    },
    focus: () => {},
  } satisfies CheckboxGroupControllerApi);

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
    handle,
    "root",
    { ...element, className, style, ref: mergeRefs(rootRef, hostRef), children: rows },
    render,
  );

  if (children === undefined) {
    return root;
  }
  return createElement(CheckboxGroupScopeContext.Provider, { value: scope }, root);
}

