// The text input on the Solid headless path.
//
// `inputPrimitive` owns the value, the clear/Enter/Escape grammar, the mirrored
// attributes and the parts; Solid owns every element. The wrapper places the
// parts, keeps the control's node for focus after a clear, and restores the
// control's value from the state after an input event.
//
// Why the restore exists at all: React treats a `value` prop as controlled and
// rewrites the DOM itself when the prop did not change. Solid only assigns the
// property when the bound expression changes, so a *controlled* field whose host
// refused a keystroke would keep the refused character on screen. The extra
// `onInput` below chains after the primitive's own listener (the adapter merges
// by event type), reads the post-gesture state and writes it back.
//
// The markup: the root is always
// `div[data-slot="input-group"][data-part="input-wrapper"]`, the control is the
// `input[data-slot="input"]` inside it, and `clearable` only decides whether the
// clear button exists.
//
// `ref` is Solid's spelling: it receives the root element.
//
// @stable — follows semver.

import { splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { inputPrimitive } from "@bevelo/core";
import type { InputPartState, InputType, PrimitiveInputApi } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { fieldApi } from "./field-api";
import type { HeadlessPartRender } from "./headless";

export type InputProps = {
  /** Controlled value. When left out, the input keeps its own copy. */
  value?: string;
  /** Starting value when uncontrolled. */
  defaultValue?: string;
  type?: InputType;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  invalid?: boolean;
  /** The value is known-good: sets `data-valid`. Invalid wins
   * when both are set. */
  valid?: boolean;
  name?: string;
  /** Accessible name when the host has no separate label element. */
  label?: string;
  autocomplete?: string;
  inputMode?: string;
  id?: string;
  describedBy?: string;
  clearable?: boolean;
  onChange?: (value: string) => void;
  onEnter?: (value: string) => void;
  onClear?: () => void;
  /** Solid's class spelling. */
  class?: string;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the root's element. It receives the part's props and state. */
  /** Receives the field's api (`clear`, `focus`, `setValue`, ...) while mounted. */
  controller?: Controller<InputApi>;
  render?: HeadlessPartRender<InputPartState>;
  /** The root element. */
  ref?: unknown;
  /** Accepted for JSX parity; the wrapper renders the component's own parts. */
  children?: JSX.Element;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const OWNED = [
  "value",
  "defaultValue",
  "type",
  "placeholder",
  "disabled",
  "readOnly",
  "required",
  "invalid",
  "valid",
  "name",
  "label",
  "autocomplete",
  "inputMode",
  "id",
  "describedBy",
  "clearable",
  "onChange",
  "onEnter",
  "onClear",
  "render",
  "controller",
  "ref",
  "children",
] as const;

/** The imperative surface a controller carries: the primitive's api plus `focus`. */
export type InputApi = PrimitiveInputApi & { focus(): void };

/** A controller for a `Input`: its api, once the field is mounted. */
export function createInputController(): Controller<InputApi> {
  return createController<InputApi>();
}

export function Input(props: InputProps): JSX.Element {
  const [local, element] = splitProps(props, OWNED);

  const handle = usePrimitive(inputPrimitive, () => ({
    ...(local.value === undefined ? {} : { value: local.value }),
    defaultValue: local.defaultValue ?? "",
    type: local.type ?? "text",
    placeholder: local.placeholder ?? "",
    disabled: local.disabled === true,
    readOnly: local.readOnly === true,
    required: local.required === true,
    invalid: local.invalid === true,
    valid: local.valid === true,
    name: local.name ?? "",
    label: local.label ?? "",
    autocomplete: local.autocomplete ?? "",
    inputMode: local.inputMode ?? "",
    id: local.id ?? "",
    describedBy: local.describedBy ?? "",
    clearable: local.clearable === true,
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onEnter === undefined ? {} : { onEnter: local.onEnter }),
    ...(local.onClear === undefined ? {} : { onClear: local.onClear }),
  }));

  // The `×` is component-owned content, so it is placed here: the kernel has no
  // content slot.
  const icon = usePart(handle, "clear-icon", () => ({ children: "\u00d7" }));
  const clear = usePart(handle, "clear", () => ({
    children: icon,
  }));
  let control: HTMLElement | undefined;
  useControllerAttach(local.controller, fieldApi(handle.api as PrimitiveInputApi, () => control));
  const controlNode = usePart<InputPartState>(handle, "control", () => ({
    ref: (node: HTMLElement) => {
      control = node;
    },
  }));

  return usePart<InputPartState>(
    handle,
    "root",
    () => ({
      ...element,
      ...(local.ref === undefined ? {} : { ref: local.ref }),
      children: [controlNode, clear],
    }),
    local.render,
  );
}
