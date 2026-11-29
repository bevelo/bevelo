// The Solid adapter for the checkbox-group primitive.
//
// The primitive owns the set, the tab stop (`activeId`) and the movement model
// (`stepActive`/`edgeActive`); the row's control writes its own `tabindex` from
// the active id, so no DOM engine writes attributes behind the renderer's back.
//
// Solid's half is the focus: after an arrow, Home or End the primitive has already
// moved `activeId`, and this wrapper focuses the control whose `data-value` is the
// new id. The primitive cannot do that itself — it has no elements.
//
// @stable — follows semver.

import { createMemo, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { checkboxGroupPrimitive } from "@ui-kit/core";
import type { CheckboxGroupItem } from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";

/** The control's part state, as a render function sees it. */
interface CheckboxGroupControlState {
  readonly id: string;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly state: "checked" | "unchecked";
}

// Shared with every omitting render: the kernel diffs payloads by identity,
// so a fresh fallback array would resynchronize state every pass.
const EMPTY_ITEMS: readonly never[] = [];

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
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the group element. It receives the part's props and state. */
  render?: HeadlessPartRender<Record<string, unknown>>;
  /** The group element. */
  ref?: unknown;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const OPTION_KEYS = [
  "value",
  "defaultValue",
  "label",
  "items",
  "orientation",
  "disabled",
  "onChange",
  "onValueChange",
  "render",
  "ref",
] as const;

type GroupHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

/** One box: the row, its control, the mark and the two text slots. */
function CheckboxGroupRow(props: {
  readonly handle: GroupHandle;
  readonly index: number;
  readonly item: CheckboxGroupItem;
}): JSX.Element {
  const address = { index: props.index };
  const mark = usePart(props.handle, "indicator", {}, undefined, address);
  const control = usePart<CheckboxGroupControlState>(
    props.handle,
    "checkbox",
    () => ({ children: mark }),
    undefined,
    address,
  );
  const text = usePart(props.handle, "label", () => ({ children: props.item.label }), undefined, address);
  const description = usePart(
    props.handle,
    "description",
    () =>
      props.item.description === undefined || props.item.description === ""
        ? {}
        : { children: props.item.description },
    undefined,
    address,
  );
  return usePart<Record<string, unknown>>(
    props.handle,
    "item",
    () => ({ children: [control, text, description] }),
    undefined,
    address,
  );
}

export function CheckboxGroup(props: CheckboxGroupProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  const options = () => ({
    ...(local.value === undefined ? {} : { value: local.value }),
    ...(local.defaultValue === undefined ? {} : { defaultValue: local.defaultValue }),
    label: local.label ?? "",
    items: local.items ?? EMPTY_ITEMS,
    orientation: local.orientation ?? "vertical",
    disabled: local.disabled === true,
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onValueChange === undefined ? {} : { onValueChange: local.onValueChange }),
  });

  const handle = usePrimitive(checkboxGroupPrimitive, options);

  // Memoised so a state change does not rebuild the rows: the memo reads only the
  // item list, and each row reads the state it needs through its own parts.
  const rows = createMemo(() =>
    (local.items ?? []).map((item, index) => (
      <CheckboxGroupRow
        handle={handle as unknown as GroupHandle}
        index={index}
        item={item}
      />
    )),
  );

  return usePart<Record<string, unknown>>(
    handle,
    "root",
    () => ({
      ...element,
      ...(local.ref === undefined ? {} : { ref: local.ref }),
      children: rows(),
    }),
    local.render,
  );
}
