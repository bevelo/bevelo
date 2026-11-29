// The composition surface for `Select`, on the headless adapter.
//
// A root that creates the instance and publishes it, and one component per
// `data-part` the component renders. A host that wants the kit's whole element
// uses `Select` from its wrapper; this file is for the host that places the
// pieces itself.
//
// The exported names are the generated surface's. The tags and the attributes
// come from the primitive's slots, so a part renders the same markup the composed
// wrapper renders for it. `index`/`scope` select a repetition: one `option` per
// host-array position, and `label`/`icon` in their row (`scope="item"`), group
// (`scope="group"`) and trigger-value (`scope="value"`) shapes.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { selectPrimitive } from "@ui-kit/core";
import type { PrimitiveSelectOptions } from "@ui-kit/core";
import type { ReactNode } from "react";
import { createParts } from "./headless";
import type { HeadlessPartProps, HeadlessRootProps } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export type SelectRootProps = HeadlessRootProps<PrimitiveSelectOptions>;

const parts = createParts(selectPrimitive, {
  root: "div",
  button: "button",
  value: "span",
  icon: "span",
  label: "span",
  indicator: "span",
  group: "div",
  option: "div",
  all: "div",
  input: "input",
  listbox: "div",
  content: { tag: "div", portal: true },
  status: "div",
  clear: "button",
});

/** The composition root: it creates the instance and renders the root part. */
export const SelectRoot = Object.assign(parts.Root, { displayName: "SelectRoot" }) as (
  props: SelectRootProps,
) => ReactNode;

export const SelectOption = parts.Option;
export const SelectIcon = parts.Icon;
export const SelectLabel = parts.Label;
export const SelectIndicator = parts.Indicator;
export const SelectAll = parts.All;
export const SelectInput = parts.Input;
export const SelectStatus = parts.Status;
export const SelectListbox = parts.Listbox;
export const SelectButton = parts.Button;
export const SelectGroup = parts.Group;
export const SelectContent = parts.Content;
export const SelectClear = parts.Clear;

export function SelectValue(props: HeadlessPartProps): ReactNode {
  const handle = parts.useHandle();
  const state = handle.state as { readonly text?: string };
  if (props.children !== undefined || props.render !== undefined) {
    return parts.Value(props);
  }
  return parts.Value({ ...props, children: state.text ?? "" });
}
