// A number input, on the headless kernel — the Solid wrapper.
//
// The primitive owns the value, the draft text, the parsing/clamping/formatting
// and the keyboard grammar; Solid owns the field, the two step buttons and the
// hidden form carrier. Press-and-hold is DOM work, so it stays here: the
// primitive steps (`api.step`), and this wrapper binds `createRepeat` to each
// button and moves focus back to the field after a press.
//
// @stable — follows semver.

import { createContext, createSignal, onCleanup, onMount, splitProps, useContext } from "solid-js";
import type { JSX } from "solid-js";
import { bindNumberScrub, numberInputPrimitive } from "@bevelo/core";
import type { NumberScrubState, PrimitiveNumberInputApi } from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessPartRender } from "./headless";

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
  value?: number | undefined;
  /** Starting value when uncontrolled. */
  defaultValue?: number | undefined;
  /** Lower bound; absent means unbounded. */
  min?: number | undefined;
  /** Upper bound; absent means unbounded. */
  max?: number | undefined;
  step?: number | undefined;
  /** Decimal places used to format; derived from step when absent. */
  precision?: number | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  /** Accessible name when the host has no separate label element. */
  label?: string | undefined;
  onChange?: ((value: number | undefined) => void) | undefined;
  /** Formats the committed value; pair it with parse. */
  format?: ((value: number) => string) | undefined;
  /** Parses typed text; returning undefined reports "no value". */
  parse?: ((text: string) => number | undefined) | undefined;
  /** Form field name; when present a hidden input submits the value. */
  name?: string | undefined;
  /** The steps one `{ large: true }` controller call moves; defaults to ten steps. */
  largeStep?: number | undefined;
  /** The id of a form elsewhere in the page that the hidden carrier joins. */
  form?: string | undefined;
  /** Receives the field's api (`increment`, `decrement`, `setValue`, `getValue`, `focus`) while mounted. */
  controller?: Controller<NumberInputApi> | undefined;
  /** Content inside the root before the field, such as a `NumberInputScrubArea`. */
  children?: JSX.Element;
  class?: string | undefined;
  className?: string | undefined;
  style?: JSX.CSSProperties | string | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<NumberInputPartState> | undefined;
  /** The root element. */
  ref?: unknown | undefined;
} & {
  [key: `data-${string}`]: string | number | boolean | undefined;
  [key: `aria-${string}`]: string | number | boolean | undefined;
};

const OPTION_KEYS = [
  "value",
  "defaultValue",
  "min",
  "max",
  "step",
  "precision",
  "disabled",
  "readOnly",
  "label",
  "onChange",
  "format",
  "parse",
  "name",
  "largeStep",
  "form",
  "controller",
  "children",
  "render",
] as const;

/** The imperative surface a controller carries. */
export interface NumberInputApi {
  focus(): void;
  /** Steps up by a count, by one large step (`{ large: true }`), or by one step. */
  increment(options?: number | { readonly large?: boolean | undefined }): void;
  decrement(options?: number | { readonly large?: boolean | undefined }): void;
  setValue(value: number | undefined): void;
  getValue(): number | undefined;
}

/** A controller for a `NumberInput`: its api, once the field is mounted. */
export function createNumberInputController(): Controller<NumberInputApi> {
  return createController<NumberInputApi>();
}

/** What a scrub area inside a number input steps through. */
interface ScrubTarget {
  step(steps: number): void;
  blocked(): boolean;
}

const ScrubTargetContext = createContext<ScrubTarget | undefined>(undefined);

export function NumberInput(props: NumberInputProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  // A function, not an object: the adapter reads it inside its update effect, so
  // every prop read here is tracked and a changed option reaches the primitive.
  const handle = usePrimitive(numberInputPrimitive, () => ({
    ...(local.value === undefined ? {} : { value: local.value }),
    ...(local.defaultValue === undefined ? {} : { defaultValue: local.defaultValue }),
    ...(local.min === undefined ? {} : { min: local.min }),
    ...(local.max === undefined ? {} : { max: local.max }),
    ...(local.step === undefined ? {} : { step: local.step }),
    ...(local.precision === undefined ? {} : { precision: local.precision }),
    disabled: local.disabled === true,
    readOnly: local.readOnly === true,
    label: local.label ?? "",
    name: local.name ?? "",
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.format === undefined ? {} : { format: local.format }),
    ...(local.parse === undefined ? {} : { parse: local.parse }),
  }));
  const kernel = handle.api as PrimitiveNumberInputApi;
  let controlElement: HTMLElement | undefined;
  const stepsFor = (options: number | { readonly large?: boolean | undefined } | undefined): number => {
    if (typeof options === "number") return options;
    const step = local.step ?? 1;
    return options?.large === true ? Math.round((local.largeStep ?? step * 10) / (step || 1)) : 1;
  };
  useControllerAttach(local.controller, {
    focus: () => controlElement?.focus(),
    increment: (options) => kernel.step(stepsFor(options)),
    decrement: (options) => kernel.step(-stepsFor(options)),
    setValue: (next) => kernel.setValue(next),
    getValue: () => (handle.instance.get() as { value?: number }).value,
  });
  const scrubTarget: ScrubTarget = {
    step: (steps) => kernel.step(steps),
    blocked: () => local.disabled === true || local.readOnly === true,
  };

  // Every part is read unconditionally; the carrier is `when`-gated on `name`.
  const control = usePart(handle, "control", () => ({
    ref: (node: HTMLElement) => {
      controlElement = node;
    },
  }));
  const decrement = usePart(handle, "decrement", () => ({}));
  const increment = usePart(handle, "increment", () => ({}));
  const group = usePart(handle, "group", () => ({
    children: (
      <>
        {control}
        {decrement}
        {increment}
      </>
    ),
  }));
  const carrier = usePart(handle, "input", () => (local.form === undefined ? {} : { form: local.form }));

  return usePart<NumberInputPartState>(
    handle,
    "root",
    () => ({
      ...element,
      children: (
        <>
          <ScrubTargetContext.Provider value={scrubTarget}>{local.children}</ScrubTargetContext.Provider>
          {group}
          {carrier}
        </>
      ),
    }),
    local.render,
  );
}

/**
 * A scrub area inside a `NumberInput`: pressing on it and dragging steps the
 * value. Function children receive `{ scrubbing, x, y }`, the pointer position
 * a cursor follows.
 */
export function NumberInputScrubArea(props: {
  /** Which drag axis steps the value. Up and right step up. */
  readonly direction?: "horizontal" | "vertical" | undefined;
  /** Pixels of travel per step. */
  readonly pixelsPerStep?: number | undefined;
  readonly children?: JSX.Element | ((state: NumberScrubState) => JSX.Element);
}): JSX.Element {
  const target = useContext(ScrubTargetContext);
  const [scrub, setScrub] = createSignal<NumberScrubState>({ scrubbing: false, x: 0, y: 0 });
  let element: HTMLDivElement | undefined;
  onMount(() => {
    if (target === undefined || element === undefined) return;
    onCleanup(
      bindNumberScrub(element, {
        step: (steps) => target.step(steps),
        blocked: () => target.blocked(),
        direction: props.direction,
        pixelsPerStep: props.pixelsPerStep,
        onScrub: setScrub,
      }),
    );
  });
  const content = (): JSX.Element => {
    const children = props.children;
    return typeof children === "function" ? (children as (state: NumberScrubState) => JSX.Element)(scrub()) : children;
  };
  return (
    <div ref={element} data-slot="number-input-scrub-area">
      {content()}
    </div>
  );
}
