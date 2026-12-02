// The password field on the Solid headless path.
//
// `passwordInputPrimitive` owns the value, the reveal flag, the Caps Lock fact,
// the strength score, the hint id and every part's attributes; Solid owns every
// element.
//
// The wrapper keeps the control's node for the two things a type swap costs: the
// selection (assigning `input.type` can clear it) and the value (Solid only
// writes a property when its bound expression changes). It snapshots the caret
// when the toggle is pressed — the primitive's own mousedown handler keeps focus
// in the field — and restores it in an effect that reads the instance's revision.
//
// The markup: root, control, toggle, hint, Caps Lock
// status and the four strength bars, with no wrapper element between the root
// and its children.
//
// @stable — follows semver.

import { onCleanup, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { passwordInputPrimitive } from "@bevelo/core";
import type { PasswordInputPartState, PrimitivePasswordInputApi } from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessPartRender } from "./headless";

export type PasswordInputProps = {
  /** Controlled value. When left out, the input keeps its own copy. */
  value?: string;
  defaultValue?: string;
  disabled?: boolean;
  /** Accessible name when the host has no separate label element. */
  label?: string;
  /** Whether the password starts readable. A host change after creation is
   * ignored: the toggle belongs to the user once the component exists. */
  visible?: boolean;
  onChange?: (value: string) => void;
  /** Id prefix for the visually hidden hint that describes the input. */
  id?: string;
  /** Draws the strength meter under the field. */
  showStrength?: boolean;
  /** Overrides the adapter's generated id seed (stable server output). */
  idSeed?: string;
  /** Refuses edits while staying focusable; lands on the native input. */
  readOnly?: boolean;
  /** Blocks form submission while empty; lands on the native input. */
  required?: boolean;
  /** Marks the native input `aria-invalid`. */
  invalid?: boolean;
  /** The native input's form field name. */
  name?: string;
  /** The id of a form elsewhere in the page that the native input joins. */
  form?: string;
  /** The native input's `autocomplete` hint, such as `current-password`. */
  autocomplete?: string;
  /** The characters became readable (`true`) or masked again (`false`). */
  onVisibleChange?: (visible: boolean) => void;
  /** The toggle's content, from the visibility and Caps Lock state. */
  toggle?: (state: { readonly visible: boolean; readonly capsLock: boolean }) => JSX.Element;
  /** Receives the field's api (`reveal`, `setVisible`, `focus`, ...) while mounted. */
  controller?: Controller<PasswordInputApi>;
  /** Solid's class spelling. */
  class?: string;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string;
  style?: JSX.CSSProperties | string;
  render?: HeadlessPartRender<PasswordInputPartState>;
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
  "disabled",
  "label",
  "visible",
  "onChange",
  "id",
  "showStrength",
  "idSeed",
  "readOnly",
  "required",
  "invalid",
  "name",
  "form",
  "autocomplete",
  "onVisibleChange",
  "toggle",
  "controller",
  "render",
  "ref",
  "children",
] as const;

/** The imperative surface a controller carries. */
export type PasswordInputApi = PrimitivePasswordInputApi & {
  getValue(): string;
  clear(): void;
  isVisible(): boolean;
  /** Whether the characters are readable right now. */
  revealed(): boolean;
  setVisible(visible: boolean): void;
  toggleVisible(): void;
  /** Whether the last key event reported Caps Lock on. */
  capsLock(): boolean;
  focus(): void;
};

/** A controller for a `PasswordInput`: its api, once the field is mounted. */
export function createPasswordInputController(): Controller<PasswordInputApi> {
  return createController<PasswordInputApi>();
}

export function PasswordInput(props: PasswordInputProps): JSX.Element {
  const [local, element] = splitProps(props, OWNED);

  const handle = usePrimitive(passwordInputPrimitive, () => ({
    ...(local.value === undefined ? {} : { value: local.value }),
    defaultValue: local.defaultValue ?? "",
    disabled: local.disabled === true,
    label: local.label ?? "Password",
    visible: local.visible === true,
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    id: local.id ?? "",
    showStrength: local.showStrength !== false,
    ...(local.idSeed === undefined ? {} : { idSeed: local.idSeed }),
  }));

  const state = (): PasswordInputPartState =>
    handle.state() as unknown as PasswordInputPartState;
  const read = (): { shown?: boolean; capsLock?: boolean } =>
    handle.instance.get() as { shown?: boolean; capsLock?: boolean };
  const shown = (): boolean => read().shown === true;
  let control: HTMLElement | undefined;
  const kernel = handle.api as PrimitivePasswordInputApi;
  useControllerAttach(local.controller, {
    ...kernel,
    getValue: () => kernel.value(),
    clear: () => kernel.setValue(""),
    isVisible: shown,
    revealed: shown,
    setVisible: (next: boolean) => (next ? kernel.reveal() : kernel.hide()),
    toggleVisible: () => kernel.toggleReveal(),
    capsLock: () => read().capsLock === true,
    focus: () => control?.focus(),
  });
  // The primitive keeps the visibility as state and reports no change, so the
  // wrapper watches it.
  let lastShown = shown();
  onCleanup(
    handle.instance.subscribe(() => {
      const next = shown();
      if (next === lastShown) return;
      lastShown = next;
      local.onVisibleChange?.(next);
    }),
  );
  const hintText = (): string => {
    const hint = handle.part("hint")?.state as { readonly text?: string } | undefined;
    return hint?.text ?? "";
  };

  // Each bar is its own part; they are created once, in the component body, so
  // a state change updates them instead of rebuilding the meter.
  const levels = [0, 1, 2, 3].map((index) =>
    usePart(handle, "strength-level", () => ({}), undefined, { index }),
  );
  const strength = usePart(handle, "strength", () => ({ children: levels }));
  const capsLock = usePart(handle, "caps-lock", () => ({
    children: "Caps Lock is on.",
  }));
  const hint = usePart(handle, "hint", () => ({ children: hintText() }));
  const toggle = usePart(handle, "toggle", () => ({
    children:
      local.toggle?.({ visible: state().shown === true, capsLock: state().capsLock === true }) ??
      (state().shown ? "Hide" : "Show"),
  }));
  const controlNode = usePart<PasswordInputPartState>(handle, "control", () => ({
    ...(local.name === undefined ? {} : { name: local.name }),
    ...(local.form === undefined ? {} : { form: local.form }),
    ...(local.autocomplete === undefined ? {} : { autocomplete: local.autocomplete }),
    ...(local.required === true ? { required: true } : {}),
    ...(local.readOnly === true ? { readOnly: true } : {}),
    ...(local.invalid === true ? { "aria-invalid": "true" } : {}),
    ref: (node: HTMLElement) => {
      control = node;
    },
  }));

  return usePart<PasswordInputPartState>(
    handle,
    "root",
    () => ({
      ...element,
      ...(local.ref === undefined ? {} : { ref: local.ref }),
      children: [controlNode, toggle, hint, capsLock, strength],
    }),
    local.render,
  );
}
