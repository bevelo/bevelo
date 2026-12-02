// The Solid adapter for the switch primitive.
//
// The primitive owns the state, the attributes and the listeners; Solid owns
// every element. This is the headless path — the same parts React's wrapper
// places, with Solid's own idioms: props are read through `splitProps` so the
// update effect tracks exactly the options, and the parts are ordinary JSX.
//
// `checked` on the hidden form carrier is the one place the adapters differ.
// React reads a `checked` attribute as initial state and warns when both
// `checked` and `defaultChecked` are present, so React binds the live value and
// drops the translated prop. Solid assigns `checked` as a DOM property, so it
// passes the live value explicitly here; the primitive's attributes are dropped
// for `false`, and a form carrier must go back to unchecked when the switch
// does.
//
// @stable — follows semver.

import { Show, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { switchPrimitive } from "@bevelo/core";
import type { Child, PrimitiveSwitchApi } from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { descriptionNodes, isDescriptionList } from "./description-content";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessPartRender } from "./headless";

/** The control's part state, as a render function sees it. */
interface SwitchPartState {
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly invalid: boolean;
  readonly labelled: boolean;
  readonly state: "on" | "off";
}

export type SwitchProps = {
  checked?: boolean;
  defaultChecked?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  invalid?: boolean;
  label?: string;
  ariaLabel?: string;
  labelledBy?: string;
  name?: string;
  value?: string;
  /** Associates the form carrier with a form the switch is not inside. */
  form?: string;
  /** Makes the form carrier required, so an unchecked switch blocks submission. */
  required?: boolean;
  /** Receives the primitive's api (`toggle`, `checked`, `setChecked`) while mounted. */
  controller?: Controller<PrimitiveSwitchApi>;
  onChange?: (checked: boolean) => void;
  /**
   * Custom content for the moving mark; it replaces the drawn thumb. Solid nodes
   * render as they are; a `Child[]` (the description list a `@bevelo/icons` icon
   * returns) is converted to Solid nodes.
   */
  indicator?: JSX.Element | readonly Child[];
  id?: string;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the control's element. It receives the part's props and state. */
  render?: HeadlessPartRender<SwitchPartState>;
  /** The control element. */
  ref?: unknown;
  /** Content for the mark, when `indicator` is not given. */
  children?: JSX.Element;
} & {
  [key: `data-${string}`]: string | number | boolean | undefined;
  [key: `aria-${string}`]: string | number | boolean | undefined;
};

const OPTION_KEYS = [
  "checked",
  "defaultChecked",
  "disabled",
  "readOnly",
  "invalid",
  "label",
  "ariaLabel",
  "labelledBy",
  "name",
  "value",
  "form",
  "required",
  "controller",
  "indicator",
  "onChange",
  "render",
  "children",
] as const;

/** The mark's content: Solid nodes as they are, descriptions converted. */
function markContent(indicator: JSX.Element | readonly Child[]): JSX.Element {
  if (!isDescriptionList(indicator)) {
    return indicator as JSX.Element;
  }
  return descriptionNodes(indicator);
}

export function Switch(props: SwitchProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  // A function, not an object: the adapter reads it inside its update effect,
  // so every prop read here is tracked and a changed option reaches the
  // primitive.
  const options = () => ({
    ...(local.checked === undefined ? {} : { checked: local.checked }),
    ...(local.defaultChecked === undefined ? {} : { defaultChecked: local.defaultChecked }),
    disabled: local.disabled === true,
    readOnly: local.readOnly === true,
    invalid: local.invalid === true,
    label: local.label ?? "",
    ariaLabel: local.ariaLabel ?? "",
    labelledBy: local.labelledBy ?? "",
    name: local.name ?? "",
    value: local.value ?? "",
    ...(local.form === undefined ? {} : { form: local.form }),
    // A flag, not the content: the kernel has no children.
    indicator: local.indicator !== undefined,
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
  });

  const handle = usePrimitive(switchPrimitive, options);
  useControllerAttach(local.controller, handle.api as PrimitiveSwitchApi);
  const state = (): SwitchPartState => handle.state() as unknown as SwitchPartState;

  const mark = (): JSX.Element | undefined =>
    local.indicator === undefined ? local.children : markContent(local.indicator);

  const thumb = usePart<SwitchPartState>(handle, "thumb", () => {
    const content = mark();
    return content === undefined ? {} : { children: content };
  });

  const input = usePart<{ checked: boolean }>(
    handle,
    "input",
    {},
    (partProps, partState) => (
      <input {...partProps} required={local.required === true} checked={partState.checked === true} />
    ),
  );

  const control = usePart<SwitchPartState>(
    handle,
    "root",
    () => ({ ...element, children: [thumb, input] }),
    local.render,
  );

  // Every part is read unconditionally: `label`/`label-text` are `when`-gated in
  // the primitive, so they render nothing in the bare-control shape, and the
  // shape itself is fixed when the instance is created.
  const text = usePart<{ label: string }>(handle, "label-text", () => ({
    children: local.label ?? "",
  }));
  const row = usePart<SwitchPartState>(handle, "label", () => ({
    children: [text, control],
  }));

  return <Show when={state().labelled === true} fallback={control}>{row}</Show>;
}

/** A controller for a `Switch`: its api, once the control is mounted. */
export function createSwitchController(): Controller<PrimitiveSwitchApi> {
  return createController<PrimitiveSwitchApi>();
}
