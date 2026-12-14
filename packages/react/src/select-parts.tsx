// The composition surface for `Select`, on the headless adapter.
//
// A root that creates the instance and publishes it, and one component per
// `data-part` the component renders. A host that wants the kit's whole element
// uses `Select` from its wrapper; this file is for the host that places the
// pieces itself.
//
// The tags and the attributes come from the primitive's slots, so a part renders the same markup the composed
// wrapper renders for it. `index`/`scope` select a repetition: one `option` per
// host-array position, and `label`/`icon` in their row (`scope="item"`), group
// (`scope="group"`) and trigger-value (`scope="value"`) shapes.
//
// @experimental — may change in any minor release.

import { selectPrimitive } from "@bevelo/core";
import type { PrimitiveSelectOptions } from "@bevelo/core";
import type { ReactNode } from "react";
import { createParts } from "./headless";
import type { HeadlessPartProps, HeadlessRootProps } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export type SelectRootPartProps = HeadlessRootProps<PrimitiveSelectOptions>;

const parts = /* @__PURE__ */ createParts(selectPrimitive, {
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
export const SelectRootPart = Object.assign(parts.Root, { displayName: "SelectRootPart" }) as (
  props: SelectRootPartProps,
) => ReactNode;

export const SelectOptionPart = parts.Option;
export const SelectIconPart = parts.Icon;
export const SelectLabelPart = parts.Label;
export const SelectIndicatorPart = parts.Indicator;
export const SelectAllPart = parts.All;
export const SelectInputPart = parts.Input;
export const SelectStatusPart = parts.Status;
export const SelectListboxPart = parts.Listbox;
export const SelectButtonPart = parts.Button;
export const SelectGroupPart = parts.Group;
export const SelectContentPart = parts.Content;
export const SelectClearPart = parts.Clear;

export function SelectValuePart<State = Record<string, unknown>>(props: HeadlessPartProps<State>): ReactNode {
  const handle = parts.useHandle();
  const state = handle.state as { readonly text?: string };
  if (props.children !== undefined || props.render !== undefined) {
    return parts.Value<State>(props);
  }
  return parts.Value<State>({ ...props, children: state.text ?? "" });
}
