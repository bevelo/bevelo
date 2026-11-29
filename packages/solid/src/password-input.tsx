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
// Markup is the view-based component's: root, control, toggle, hint, Caps Lock
// status and the four strength bars, with no wrapper element between the root
// and its children.
//
// @stable — follows semver.

import { createEffect, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { passwordInputPrimitive } from "@ui-kit/core";
import type { PasswordInputPartState } from "@ui-kit/core";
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
  onValueChange?: (value: string) => void;
  /** Id prefix for the visually hidden hint that describes the input. */
  id?: string;
  /** Draws the strength meter under the field. */
  showStrength?: boolean;
  /** Overrides the adapter's generated id seed (stable server output). */
  idSeed?: string;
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
  "onValueChange",
  "id",
  "showStrength",
  "idSeed",
  "render",
  "ref",
  "children",
] as const;

/** A selection to put back after the control's type changed. */
interface Caret {
  readonly start: number;
  readonly end: number;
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
    ...(local.onValueChange === undefined ? {} : { onValueChange: local.onValueChange }),
    id: local.id ?? "",
    showStrength: local.showStrength !== false,
    ...(local.idSeed === undefined ? {} : { idSeed: local.idSeed }),
  }));

  let control: HTMLInputElement | undefined;
  let caret: Caret | null = null;
  let previousShown = handle.instance.get().shown;
  const setControl = (node: unknown): void => {
    control = node instanceof HTMLInputElement ? node : undefined;
  };

  // The type changed: restore the caret, but only when the field held focus
  // before the press (a pointer press the primitive kept in the field). A
  // keyboard activation leaves focus on the toggle, as it always did.
  createEffect(() => {
    handle.revision();
    const shown = handle.instance.get().shown;
    if (shown === previousShown) {
      return;
    }
    previousShown = shown;
    const node = control;
    const saved = caret;
    caret = null;
    if (node === undefined || saved === null) {
      return;
    }
    node.focus();
    node.setSelectionRange(saved.start, saved.end);
  });

  const state = (): PasswordInputPartState =>
    handle.state() as unknown as PasswordInputPartState;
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
    children: state().shown ? "Hide" : "Show",
    onMouseDown: () => {
      const node = control;
      if (node === undefined) {
        return;
      }
      // Before the press moves focus; the primitive's mousedown listener then
      // keeps it in the field, so the caret is still meaningful after the render.
      caret =
        document.activeElement === node
          ? { start: node.selectionStart ?? 0, end: node.selectionEnd ?? 0 }
          : null;
    },
  }));
  const controlNode = usePart<PasswordInputPartState>(handle, "control", () => ({
    ref: setControl,
    onInput: (event: Event) => {
      const node = event.currentTarget;
      if (!(node instanceof HTMLInputElement)) {
        return;
      }
      const live = handle.instance.get().value;
      if (node.value !== live) {
        node.value = live;
      }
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
