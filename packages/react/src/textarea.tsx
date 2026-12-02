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
// Markup is the view-based component's: the root is always the wrapper (so
// `clearable` and `showCount` add children instead of changing the root tag),
// then the control, the live counter and the clear button, in that order. The
// counter's text and the clear button's `×` are component-owned content the
// kernel has no slot for (plan W1-14).
//
// @stable — follows semver.

import { createElement, Fragment, useMemo, useRef } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { textareaPrimitive } from "@bevelo/core";
import type {
  PrimitiveTextareaApi,
  TextareaPartState,
  TextareaResize,
} from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { hostChannelProps } from "./host-channels";
import { usePart, usePrimitive } from "./headless";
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
  className?: string;
  style?: CSSProperties;
  render?: RenderProp<PartElementProps<TextareaPartState>, TextareaPartState>;
  /** The root element. */
  ref?: Ref<HTMLElement>;
  /** Receives the component's api (`clear`, `focus`, `setValue`, ...) while mounted. */
  controller?: Controller<TextareaApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

function elementRef<T extends Element>(
  holder: { current: T | null },
  matches: (node: Element) => node is T,
): (node: Element | null) => void {
  return (node) => {
    holder.current = node !== null && matches(node) ? node : null;
  };
}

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
    disabled = false,
    readOnly = false,
    required = false,
    invalid = false,
    valid = false,
    name = "",
    label = "",
    autocomplete = "",
    inputMode = "",
    id = "",
    describedBy = "",
    clearable = false,
    clearLabel = "Clear",
    onChange,
    onValueChange,
    onEnter,
    onClear,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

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
    ...(onValueChange === undefined ? {} : { onValueChange }),
    ...(onEnter === undefined ? {} : { onEnter }),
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

  const counterState = handle.part("counter")?.state as
    | { readonly text?: string }
    | undefined;
  const icon = usePart(handle as never, "clear-icon", { children: "\u00d7" });
  const counter = usePart(handle as never, "counter", {
    children: counterState?.text ?? "",
  });
  const clear = usePart(handle as never, "clear", {
    children: icon,
  });
  const controlNode = usePart<TextareaPartState>(handle as never, "control", {
    ref: elementRef(
      control,
      (node): node is HTMLTextAreaElement => node instanceof HTMLTextAreaElement,
    ),
  });

  return usePart<TextareaPartState>(
    handle as never,
    "root",
    {
      ...hostChannelProps(element as Record<string, unknown>),
      className,
      style,
      ref,
      // The control, then the live count, then the clear button — the order the
      // view-based component rendered.
      children: createElement(Fragment, null, controlNode, counter, clear),
    },
    render,
  );
}

Textarea.displayName = "Textarea";

/** A controller for a `Textarea`: its api, once the field is mounted. */
export function createTextareaController(): Controller<TextareaApi> {
  return createController<TextareaApi>();
}

export { createInputController } from "./input";
export { TextareaRoot, TextareaTextareaWrapper } from "./textarea-parts";
export type { TextareaRootProps } from "./textarea-parts";
