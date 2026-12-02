// The composition surface for `Select` on the headless adapter.
//
// `SelectRoot` creates the instance and provides it; each part reads the
// primitive's slot for that name off the same instance, so the markup a part
// renders is the markup the composed wrapper renders for it. `index`/`scope`
// select a repetition: one `option` per host-array position, and `label`/`icon`
// in their row (`scope="item"`), group (`scope="group"`) and trigger-value
// (`scope="value"`) shapes.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.
import type { JSX } from "solid-js";
import { selectPrimitive } from "@bevelo/core";
import type { PrimitiveSelectOptions } from "@bevelo/core";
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
export const SelectRoot = parts.Root as (props: SelectRootProps) => JSX.Element;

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

export function SelectValue(props: HeadlessPartProps): JSX.Element {
  const handle = parts.useHandle();
  const state = handle.state as () => { readonly text?: string };
  if (props.children !== undefined || props.render !== undefined) {
    return parts.Value(props);
  }
  return parts.Value({
    ...props,
    get children() {
      return state().text ?? "";
    },
  });
}
