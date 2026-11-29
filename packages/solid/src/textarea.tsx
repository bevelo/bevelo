// The textarea on the Solid headless path.
//
// `textareaPrimitive` owns the value, the count, the clear/Enter/Escape grammar
// and every part's attributes; Solid owns every element.
//
// Three things are the wrapper's, on the node it holds:
//
// - restoring the value from the state after an input event. Solid writes a
//   `value` property only when the bound expression changes, so a controlled
//   field whose host refused a keystroke would keep the refused text; React does
//   this correction itself and Solid needs it spelled out.
// - `resize`, a CSS property with no attribute equivalent.
// - `autoResize`, which measures `scrollHeight`. Both run in an effect that
//   reads the instance's revision, so a controlled update and a clear resize the
//   box exactly as typing does.
//
// Markup is the view-based component's: the wrapper root, then the control, the
// live counter and the clear button, in that order.
//
// @stable — follows semver.

import { splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { textareaPrimitive } from "@ui-kit/core";
import type { TextareaPartState, TextareaResize } from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessPartRender } from "./headless";

export type TextareaProps = {
  /** Controlled value. When left out, the textarea keeps its own. */
  value?: string;
  defaultValue?: string;
  rows?: number;
  /** 0 leaves the browser's own width in charge. */
  cols?: number;
  resize?: TextareaResize;
  /** 0 means no limit, as in HTML. */
  maxLength?: number;
  showCount?: boolean;
  autoResize?: boolean;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  invalid?: boolean;
  /** The value is known-good: the reference's data-valid state. Invalid wins
   * when both are set. */
  valid?: boolean;
  name?: string;
  label?: string;
  autocomplete?: string;
  inputMode?: string;
  id?: string;
  describedBy?: string;
  clearable?: boolean;
  /** Accessible name of the clear button. */
  clearLabel?: string;
  onChange?: (value: string) => void;
  onValueChange?: (value: string) => void;
  onEnter?: (value: string) => void;
  onClear?: () => void;
  /** Solid's class spelling. */
  class?: string;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string;
  style?: JSX.CSSProperties | string;
  render?: HeadlessPartRender<TextareaPartState>;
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
  "rows",
  "cols",
  "resize",
  "maxLength",
  "showCount",
  "autoResize",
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
  "clearLabel",
  "onChange",
  "onValueChange",
  "onEnter",
  "onClear",
  "render",
  "ref",
  "children",
] as const;

export function Textarea(props: TextareaProps): JSX.Element {
  const [local, element] = splitProps(props, OWNED);

  const handle = usePrimitive(textareaPrimitive, () => ({
    ...(local.value === undefined ? {} : { value: local.value }),
    defaultValue: local.defaultValue ?? "",
    rows: local.rows ?? 2,
    cols: local.cols ?? 0,
    resize: local.resize ?? "vertical",
    maxLength: local.maxLength ?? 0,
    showCount: local.showCount === true,
    autoResize: local.autoResize === true,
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
    clearLabel: local.clearLabel ?? "Clear",
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onValueChange === undefined ? {} : { onValueChange: local.onValueChange }),
    ...(local.onEnter === undefined ? {} : { onEnter: local.onEnter }),
    ...(local.onClear === undefined ? {} : { onClear: local.onClear }),
  }));

  const counterText = (): string => {
    const counter = handle.part("counter")?.state as
      | { readonly text?: string }
      | undefined;
    return counter?.text ?? "";
  };

  const icon = usePart(handle, "clear-icon", () => ({ children: "\u00d7" }));
  const counter = usePart(handle, "counter", () => ({ children: counterText() }));
  const clear = usePart(handle, "clear", () => ({
    children: icon,
  }));
  const controlNode = usePart<TextareaPartState>(handle, "control", () => ({}));

  return usePart<TextareaPartState>(
    handle,
    "root",
    () => ({
      ...element,
      ...(local.ref === undefined ? {} : { ref: local.ref }),
      children: [controlNode, counter, clear],
    }),
    local.render,
  );
}
