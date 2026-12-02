// A number input, on the headless kernel.
//
// The primitive owns the value, the draft text, the parsing/clamping/formatting
// and the keyboard grammar; React owns the field, the two step buttons and the
// hidden form carrier. Two behaviours stay here because they are DOM facts:
//
// - press-and-hold on a step button. The primitive still steps (`api.step`); this
//   wrapper binds `createRepeat` to each button's element and calls it, exactly
//   the way the view-based component bound it in `mount`.
// - moving focus back to the field after a step press, which the legacy click
//   listener did. The host's `onClick` chains after the primitive's, so the focus
//   lands after the step has been applied.
//
// `onChange` and `onValueChange` are one option with two names: the kernel folds
// them, so either spelling reaches the same handler and a gesture calls it once.
//
// @stable — follows semver.

import { createContext, createElement, Fragment, useContext, useMemo, useRef, useState } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { numberInputPrimitive } from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";
import * as NumberInputParts from "./number-input-parts";

/** Imperative handle for `NumberInput`. */
export interface NumberInputApi {
  focus(): void;
  increment(options?: number | { readonly large?: boolean | undefined }): void;
  decrement(options?: number | { readonly large?: boolean | undefined }): void;
  setValue(value: number | undefined): void;
  getValue(): number | undefined;
}

/** Creates an imperative controller for a `NumberInput`. */
export function createNumberInputController(): Controller<NumberInputApi> {
  return createController<NumberInputApi>();
}

/** The field's part state, as a render function sees it. */
interface NumberInputPartState {
  readonly text: string;
  readonly value: number | undefined;
  readonly empty: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
}

export type NumberInputProps = {
  /** Controlled value. When left out, the input keeps its own copy. */
  value?: number | null | undefined;
  /** Starting value when uncontrolled. */
  defaultValue?: number | undefined;
  /** Lower bound; absent means unbounded. */
  min?: number | undefined;
  /** Upper bound; absent means unbounded. */
  max?: number | undefined;
  step?: number | undefined;
  largeStep?: number | undefined;
  smallStep?: number | undefined;
  wheel?: boolean | undefined;
  locale?: string | undefined;
  form?: string | undefined;
  /** Decimal places used to format; derived from step when absent. */
  precision?: number | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  /** Accessible name when the host has no separate label element. */
  label?: string | undefined;
  onChange?: ((value: number | undefined) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ((value: number | undefined) => void) | undefined;
  onValueCommit?: ((value: number | undefined) => void) | undefined;
  /** Formats the committed value (`Intl.NumberFormatOptions` or function). */
  format?: Intl.NumberFormatOptions | ((value: number) => string) | undefined;
  /** Parses typed text; returning undefined reports "no value". */
  parse?: ((text: string) => number | undefined) | undefined;
  /** Form field name; when present a hidden input submits the value. */
  name?: string | undefined;
  controller?: Controller<NumberInputApi> | undefined;
  children?: ReactNode;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<NumberInputPartState>, NumberInputPartState> | undefined;
  /** The root element. */
  ref?: Ref<HTMLDivElement> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const NumberInputCompoundContext = createContext<HeadlessHandle<Record<string, unknown>, unknown, unknown> | null>(null);

export function NumberInput(props: NumberInputProps): ReactNode {
  const {
    value: valueProp,
    defaultValue,
    min,
    max,
    step = 1,
    largeStep = step * 10,
    smallStep: _ss,
    wheel: _wh,
    locale,
    form: _fm,
    precision,
    disabled = false,
    readOnly = false,
    label = "",
    onChange,
    onValueChange,
    onValueCommit: _ovc,
    format: formatProp,
    parse,
    name = "",
    controller,
    children,
    className,
    style,
    render,
    ref,
    ...element
  } = props;

  const value = valueProp === null ? undefined : valueProp;
  const format = useMemo(() => {
    if (typeof formatProp === "function") return formatProp;
    if (formatProp && typeof formatProp === "object") {
      try {
        const nf = new Intl.NumberFormat(locale, formatProp);
        return (v: number) => nf.format(v);
      } catch {
        return undefined;
      }
    }
    return undefined;
  }, [formatProp, locale]);

  const handle = usePrimitive(numberInputPrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(defaultValue === undefined ? {} : { defaultValue }),
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
    ...(step === undefined ? {} : { step }),
    ...(precision === undefined ? {} : { precision }),
    disabled,
    readOnly,
    label,
    name,
    ...(onChange === undefined ? {} : { onChange }),
    ...(onValueChange === undefined ? {} : { onValueChange }),
    ...(format === undefined ? {} : { format }),
    ...(parse === undefined ? {} : { parse }),
  });
  const controlRef = useRef<HTMLInputElement | null>(null);
  const controllerApi = useMemo<NumberInputApi>(
    () => ({
      focus: () => controlRef.current?.focus(),
      increment: (opts) => {
        const delta =
          typeof opts === "number" ? opts : opts?.large ? Math.round(largeStep / (step || 1)) : 1;
        (handle.api as { step?: (n: number) => void }).step?.(delta);
      },
      decrement: (opts) => {
        const delta =
          typeof opts === "number" ? opts : opts?.large ? Math.round(largeStep / (step || 1)) : 1;
        (handle.api as { step?: (n: number) => void }).step?.(-delta);
      },
      setValue: (next) => (handle.api as { setValue?: (v: number | undefined) => void }).setValue?.(next),
      getValue: () => (handle.state as { value?: number | undefined }).value,
    }),
    [handle, largeStep, step],
  );
  useControllerAttach(controller, controllerApi);

  if (children !== undefined) {
    const carrier = usePart(handle as never, "input", {});
    return createElement(
      NumberInputCompoundContext.Provider,
      { value: handle as unknown as HeadlessHandle<Record<string, unknown>, unknown, unknown> },
      usePart<NumberInputPartState>(
        handle as never,
        "root",
        {
          ...element,
          className,
          style,
          ref,
          children: createElement(Fragment, null, children, carrier),
        },
        render,
      ),
    );
  }

  const control = usePart<NumberInputPartState>(handle as never, "control", {});
  const decrement = usePart(handle as never, "decrement", {});
  const increment = usePart(handle as never, "increment", {});
  const group = usePart(handle as never, "group", {
    children: createElement(Fragment, null, control, decrement, increment),
  });
  const carrier = usePart(handle as never, "input", {});

  return usePart<NumberInputPartState>(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: createElement(Fragment, null, group, carrier),
    },
    render,
  );
}

NumberInput.displayName = "number-input";

export function NumberInputGroup(props: ComponentPropsWithoutRef<"div">): ReactNode {
  const handle = useContext(NumberInputCompoundContext);
  if (handle === null) return NumberInputParts.NumberInputGroup(props as never);
  return usePart(handle, "group", props);
}

export function NumberInputControl(props: ComponentPropsWithoutRef<"input">): ReactNode {
  const handle = useContext(NumberInputCompoundContext);
  if (handle === null) return createElement("input", { "data-part": "control", ...props });
  return usePart(handle, "control", props);
}

type StepPartState = { readonly atBound: boolean; readonly disabled: boolean };

export function NumberInputIncrement({
  children,
  render,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "children"> & {
  readonly render?: RenderProp<PartElementProps<StepPartState>, StepPartState> | ReactElement | undefined;
  readonly children?: ReactNode | ((state: StepPartState) => ReactNode);
}): ReactNode {
  const handle = useContext(NumberInputCompoundContext);
  const st = (handle?.state ?? {}) as { value?: number; max?: number; disabled?: boolean };
  const stepState: StepPartState = {
    atBound: st.max !== undefined && st.value !== undefined && st.value >= st.max,
    disabled: Boolean(st.disabled),
  };
  const body = typeof children === "function" ? children(stepState) : children;
  if (handle === null) return createElement("button", { type: "button", "data-part": "increment", ...rest }, body);
  return usePart(
    handle,
    "increment",
    { ...rest, children: body },
    typeof render === "function" ? (p => (render as (props: PartElementProps<StepPartState>, state: StepPartState) => ReactNode)(p as never, stepState)) : undefined,
  );
}

export function NumberInputDecrement({
  children,
  render,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "children"> & {
  readonly render?: RenderProp<PartElementProps<StepPartState>, StepPartState> | ReactElement | undefined;
  readonly children?: ReactNode | ((state: StepPartState) => ReactNode);
}): ReactNode {
  const handle = useContext(NumberInputCompoundContext);
  const st = (handle?.state ?? {}) as { value?: number; min?: number; disabled?: boolean };
  const stepState: StepPartState = {
    atBound: st.min !== undefined && st.value !== undefined && st.value <= st.min,
    disabled: Boolean(st.disabled),
  };
  const body = typeof children === "function" ? children(stepState) : children;
  if (handle === null) return createElement("button", { type: "button", "data-part": "decrement", ...rest }, body);
  return usePart(
    handle,
    "decrement",
    { ...rest, children: body },
    typeof render === "function" ? (p => (render as (props: PartElementProps<StepPartState>, state: StepPartState) => ReactNode)(p as never, stepState)) : undefined,
  );
}

const NumberInputScrubContext = createContext<{
  readonly scrubbing: boolean;
  readonly x: number;
  readonly y: number;
} | null>(null);

export function NumberInputScrubArea({
  direction = "horizontal",
  pixelsPerStep = 8,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  ...rest
}: ComponentPropsWithoutRef<"div"> & {
  readonly direction?: "horizontal" | "vertical" | undefined;
  readonly pixelsPerStep?: number | undefined;
}): ReactNode {
  const handle = useContext(NumberInputCompoundContext);
  const [scrub, setScrub] = useState<{
    readonly scrubbing: boolean;
    readonly x: number;
    readonly y: number;
  }>({ scrubbing: false, x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; start: number; acc: number }>({
    active: false,
    start: 0,
    acc: 0,
  });

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    onPointerDown?.(e);
    if (e.defaultPrevented || e.button !== 0) return;
    const state = handle?.state as { disabled?: boolean; readOnly?: boolean } | undefined;
    if (state?.disabled || state?.readOnly) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {}
    dragRef.current = {
      active: true,
      start: direction === "vertical" ? e.clientY : e.clientX,
      acc: 0,
    };
    setScrub({ scrubbing: true, x: e.clientX, y: e.clientY });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    onPointerMove?.(e);
    if (!dragRef.current.active) return;
    const coord = direction === "vertical" ? e.clientY : e.clientX;
    const delta = direction === "vertical" ? dragRef.current.start - coord : coord - dragRef.current.start;
    dragRef.current.start = coord;
    dragRef.current.acc += delta;
    const threshold = Math.max(1, pixelsPerStep);
    const steps = Math.trunc(dragRef.current.acc / threshold);
    if (steps !== 0) {
      dragRef.current.acc -= steps * threshold;
      (handle?.api as { step?: (n: number) => void } | undefined)?.step?.(steps);
    }
    setScrub({ scrubbing: true, x: e.clientX, y: e.clientY });
  };

  const endScrub = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    dragRef.current.acc = 0;
    setScrub((prev) => ({ ...prev, scrubbing: false }));
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {}
  };

  return createElement(
    NumberInputScrubContext.Provider,
    { value: scrub },
    createElement("div", {
      "data-slot": "scrub-area",
      ...(scrub.scrubbing ? { "data-scrubbing": "" } : {}),
      ...rest,
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
        onPointerUp?.(e);
        endScrub(e);
      },
      onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => {
        onPointerCancel?.(e);
        endScrub(e);
      },
    }),
  );
}

export function NumberInputScrubAreaCursor({
  style,
  ...props
}: ComponentPropsWithoutRef<"span">): ReactNode {
  const scrub = useContext(NumberInputScrubContext);
  if (!scrub?.scrubbing) return null;
  return createElement("span", {
    "data-slot": "scrub-area-cursor",
    ...props,
    style: {
      position: "fixed",
      left: scrub.x,
      top: scrub.y,
      transform: "translate(-50%, -50%)",
      pointerEvents: "none",
      zIndex: 50,
      ...style,
    },
  });
}

export { NumberInputRoot, NumberInputInput } from "./number-input-parts";
export type { NumberInputRootProps } from "./number-input-parts";
