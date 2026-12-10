// The textarea on the headless path.
//
// `textareaPrimitive` owns the value, the count, the clear/Enter/Escape grammar
// and every part's attributes; React owns every element.
//
// Two things are measurements rather than attributes, so they are this
// wrapper's, on the node it holds:
//
// - `resize` is a CSS property with no attribute equivalent;
// - `autoResize` fits the box to `scrollHeight`, after every render, so a
//   controlled update and a clear grow or shrink the box exactly as typing does.
//
// Both are guarded on the control being a real `<textarea>`: with `render` the
// host owns the element and may have chosen a different tag, and the wrapper
// must not write a style onto it.
//
// Markup: the root is always the wrapper (so
// `clearable` and `showCount` add children instead of changing the root tag),
// then the control, the live counter and the clear button, in that order. The
// counter's text and the clear button's `×` are component-owned content the
// kernel has no slot for.
//
// @stable — follows semver.

import { createElement, Fragment, useEffect, useMemo, useRef } from "react";
import { useFieldBinding } from "./field-context";
import type { CSSProperties, ReactNode, Ref } from "react";
import { afterFormReset, textareaPrimitive } from "@bevelo/core";
import type {
  PrimitiveTextareaApi,
  TextareaPartState,
  TextareaResize,
} from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { elementRef, hostChannelProps } from "./host-channels";
import { usePart, usePrimitive } from "./headless";
import { useTextControlProps } from "./text-control";
import type { PartElementProps, RenderProp } from "./primitive";

/** The imperative surface a controller carries. */
export interface TextareaApi extends PrimitiveTextareaApi {
  /** Focuses the control. */
  focus(): void;
}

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
  /** The value is known-good: renders `data-valid`. Invalid wins when both are
   * set. */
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
  onEnter?: (value: string) => void;
  /** Which keys submit the form: "enter" (Shift+Enter starts a new line) or "mod+enter" (Enter starts a new line). */
  submitShortcut?: "enter" | "mod+enter" | undefined;
  onClear?: () => void;
  className?: string | ((state: TextareaPartState) => string | undefined) | undefined;
  style?: CSSProperties;
  render?: RenderProp<PartElementProps<TextareaPartState>, TextareaPartState>;
  /** The root element. */
  ref?: Ref<HTMLElement>;
  /** Receives the component's api (`clear`, `focus`, `setValue`, ...) while mounted. */
  controller?: Controller<TextareaApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

export function Textarea(props: TextareaProps): ReactNode {
  const {
    value,
    defaultValue = "",
    rows = 2,
    cols = 0,
    resize = "vertical",
    maxLength = 0,
    showCount = false,
    autoResize = false,
    placeholder = "",
    disabled: disabledProp,
    readOnly = false,
    required = false,
    invalid: invalidProp = false,
    valid = false,
    name: nameProp,
    label = "",
    autocomplete = "",
    inputMode = "",
    id: idProp,
    describedBy = "",
    clearable = false,
    clearLabel = "Clear",
    onChange,
    onEnter,
    submitShortcut,
    onClear,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  // Inside a `Field` the control takes the field's id, name and disabled, and shows its invalid state.
  const bound = useFieldBinding(nameProp, disabledProp);
  const fieldInvalid = (bound.field?.state as { readonly invalid?: boolean } | undefined)?.invalid === true;
  const disabled = disabledProp ?? bound.disabled ?? false;
  const invalid = invalidProp || fieldInvalid;
  const name = nameProp ?? bound.name ?? "";
  const id = idProp ?? bound.controlId ?? "";
  const classFn = typeof className === "function" ? className : undefined;
  const rootRender =
    classFn !== undefined && render === undefined
      ? (partProps: Record<string, unknown>, state: TextareaPartState) =>
          createElement("div", { ...partProps, className: classFn(state) }, partProps["children"] as ReactNode)
      : render;

  const handle = usePrimitive(textareaPrimitive, {
    ...(value === undefined ? {} : { value }),
    defaultValue,
    rows,
    cols,
    resize,
    maxLength,
    showCount,
    autoResize,
    placeholder,
    disabled,
    readOnly,
    required,
    invalid,
    valid,
    name,
    label,
    autocomplete,
    inputMode,
    id,
    describedBy,
    clearable,
    clearLabel,
    ...(onChange === undefined ? {} : { onChange }),
    ...(onEnter === undefined ? {} : { onEnter }),
    ...(submitShortcut === undefined ? {} : { submitShortcut }),
    ...(onClear === undefined ? {} : { onClear }),
  });

  const kernel = handle.api;
  const control = useRef<HTMLTextAreaElement | null>(null);

  const controllerApi = useMemo<TextareaApi>(
    () => ({
      value: () => kernel.value(),
      setValue: (next) => kernel.setValue(next),
      enter: () => kernel.enter(),
      clear: () => {
        kernel.clear();
        control.current?.focus();
      },
      focus: () => control.current?.focus(),
    }),
    [kernel],
  );
  useControllerAttach(controller, controllerApi);

  // A native form reset restores the control's value attribute, so an uncontrolled
  // textarea takes its default value again. A controlled one is restored by its host.
  useEffect(() => {
    const form = control.current?.form;
    if (value !== undefined || !form) {
      return;
    }
    const el = control.current!;
    let cancel: (() => void) | undefined;
    const onReset = (event: Event) => {
      cancel?.();
      cancel = afterFormReset(el, event, (edited) => {
        // Text typed since the reset stays.
        if (!edited) {
          kernel.setValue(defaultValue);
        }
      });
    };
    form.addEventListener("reset", onReset);
    return () => {
      form.removeEventListener("reset", onReset);
      cancel?.();
    };
  }, [kernel, value, defaultValue]);

  const counterState = handle.part("counter")?.state as
    | { readonly text?: string }
    | undefined;
  const icon = usePart(handle, "clear-icon", { children: "\u00d7" });
  const counter = usePart(handle, "counter", {
    children: counterState?.text ?? "",
  });
  const clear = usePart(handle, "clear", {
    children: icon,
  });
  const controlNode = usePart<TextareaPartState>(handle, "control", {
    ref: elementRef(
      control,
      (node): node is HTMLTextAreaElement => node instanceof HTMLTextAreaElement,
    ),
    ...useTextControlProps(value),
  });

  return usePart<TextareaPartState>(
    handle,
    "root",
    {
      ...hostChannelProps(element as Record<string, unknown>),
      className: classFn === undefined ? className : undefined,
      style,
      ref,
      // The control, then the live count, then the clear button.
      children: createElement(Fragment, null, controlNode, counter, clear),
    },
    rootRender,
  );
}

Textarea.displayName = "Textarea";

/** A controller for a `Textarea`: its api, once the field is mounted. */
export function createTextareaController(): Controller<TextareaApi> {
  return createController<TextareaApi>();
}

export { createInputController } from "./input";

// The compatibility names for this entry.
export * from "./compat/textarea";
