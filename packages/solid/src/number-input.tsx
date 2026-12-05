// The Solid adapter for the number input primitive: a plain text field that
// holds a number, its step buttons, any number of scrub areas, and the hidden
// input the form submits. The primitive and core's bindings own the value, the
// text, the keys, the press-and-hold repeat and the scrub.
//
// Without children `NumberInput` renders the decrement button, the field and
// the increment button in a group. With children the host places
// `NumberInputGroup`, `NumberInputControl`, the buttons and scrub areas itself.
//
// @stable — follows semver.

import { createContext, splitProps, useContext } from "solid-js";
import type { JSX } from "solid-js";
import { numberInputPrimitive } from "@bevelo/core/primitives/number-input";
import type {
  NumberInputChangeDetails,
  NumberInputCommitDetails,
  NumberInputSetOptions,
  PrimitiveNumberInputApi,
  PrimitiveNumberInputOptions,
  PrimitiveNumberInputState,
} from "@bevelo/core/primitives/number-input";
import { focusNumberInput, startNumberInputScrub } from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { FieldContext } from "./field-context";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender, HeadlessPropsSource, PartOptions } from "./headless";

/** Steps and inspects a number input from outside it. */
export interface NumberInputApi {
  /** The value, or null when the field is empty. */
  getValue(): number | null;
  /** Sets the value as a user would: clamped and snapped to the step. */
  setValue(value: number | null, options?: NumberInputSetOptions): boolean;
  /** Steps up, by `largeStep` with `{ large: true }`, or by a count of steps. */
  increment(options?: number | (NumberInputSetOptions & { readonly large?: boolean })): boolean;
  /** Steps down, by `largeStep` with `{ large: true }`, or by a count of steps. */
  decrement(options?: number | (NumberInputSetOptions & { readonly large?: boolean })): boolean;
  /** Moves focus to the field. */
  focus(): void;
  /** Starts a scrub from a press on an element outside the number input. */
  scrub(event: PointerEvent, area: HTMLElement): void;
}

/** A controller for a `NumberInput`: its api, once the field is mounted. */
export function createNumberInputController(): Controller<NumberInputApi> {
  return createController<NumberInputApi>();
}

/** The props `NumberInput` takes: the options, the controller and the root element's props. */
export type NumberInputProps = Omit<PrimitiveNumberInputOptions, "onChange" | "onCommit" | "idSeed" | "controlId"> & {
  onChange?: ((value: number | null, details: NumberInputChangeDetails) => void) | undefined;
  onCommit?: ((value: number | null, details: NumberInputCommitDetails) => void) | undefined;
  /** Receives the number input's api while mounted. */
  controller?: Controller<NumberInputApi> | undefined;
  /** The parts, placed by the host. Without them the number input renders its own. */
  children?: JSX.Element | ((state: Record<string, unknown>) => JSX.Element);
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<Record<string, unknown>>;
  ref?: unknown;
  id?: string;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** The props one number input part accepts. */
export type NumberInputPartProps = {
  children?: JSX.Element | ((state: Record<string, unknown>) => JSX.Element);
  render?: HeadlessPartRender<Record<string, unknown>>;
  /** Render the part as this tag instead of the primitive's. */
  tag?: string;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  ref?: unknown;
  [key: string]: unknown;
};

type NumberInputHandle = HeadlessHandle<PrimitiveNumberInputOptions, PrimitiveNumberInputState, PrimitiveNumberInputApi>;

const OPTION_KEYS = [
  "value",
  "defaultValue",
  "min",
  "max",
  "step",
  "largeStep",
  "smallStep",
  "precision",
  "format",
  "parse",
  "locale",
  "wheel",
  "disabled",
  "readOnly",
  "required",
  "label",
  "name",
  "form",
  "onChange",
  "onCommit",
] as const;

const NumberInputContext = createContext<NumberInputHandle | undefined>(undefined);

function useNumberInputHandle(part: string): NumberInputHandle {
  const handle = useContext(NumberInputContext);
  if (handle === undefined) {
    throw new Error(`<${part}> must be rendered inside <NumberInput>.`);
  }
  return handle;
}

function partOptions(props: NumberInputPartProps): PartOptions | undefined {
  return typeof props.tag === "string" ? { tag: props.tag } : undefined;
}

const stepCall = (
  api: PrimitiveNumberInputApi,
  direction: 1 | -1,
  options: number | (NumberInputSetOptions & { readonly large?: boolean }) | undefined,
): boolean => {
  if (typeof options === "number") {
    return api.step(direction * options);
  }
  return direction > 0 ? api.increment(options) : api.decrement(options);
};

/** A number input: a field that holds a number, with its step buttons. */
export function NumberInput(props: NumberInputProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);
  const [own, rest] = splitProps(element, ["controller", "children", "render"]);
  const field = useContext(FieldContext);
  const handle = usePrimitive(numberInputPrimitive, () => {
    const fieldOptions = field?.instance.options() as { name?: string } | undefined;
    const fieldState = field?.instance.get() as { disabled?: boolean } | undefined;
    return {
      ...local,
      ...(local.disabled === undefined && fieldState?.disabled === true ? { disabled: true } : {}),
      ...(local.name === undefined && fieldOptions?.name !== undefined ? { name: fieldOptions.name } : {}),
      controlId: field === undefined ? undefined : field.api.controlId(),
    };
  }) as NumberInputHandle;
  useControllerAttach(own.controller, {
    getValue: () => handle.api.getValue(),
    setValue: (value, options) => handle.api.setValue(value, options),
    increment: (options) => stepCall(handle.api, 1, options),
    decrement: (options) => stepCall(handle.api, -1, options),
    focus: () => focusNumberInput(handle.api),
    scrub: (event, area) => startNumberInputScrub(handle.api, event, area),
  } satisfies NumberInputApi);
  const hidden = usePart(handle, "input");
  return (
    <NumberInputContext.Provider value={handle}>
      {usePart(
        handle,
        "root",
        () => ({
          ...rest,
          get children() {
            return [
              own.children ?? (
                <NumberInputGroup>
                  <NumberInputDecrement />
                  <NumberInputControl />
                  <NumberInputIncrement />
                </NumberInputGroup>
              ),
              hidden,
            ];
          },
        }),
        own.render,
      )}
    </NumberInputContext.Provider>
  );
}

/** Holds the field and its buttons. */
export function NumberInputGroup(props: NumberInputPartProps): JSX.Element {
  return usePart(useNumberInputHandle("NumberInputGroup"), "group", (() => props) as HeadlessPropsSource, props.render, partOptions(props));
}

/** The text field. It's named by a field's label, or by its own `aria-label`. */
export function NumberInputControl(props: NumberInputPartProps): JSX.Element {
  return usePart(useNumberInputHandle("NumberInputControl"), "control", (() => props) as HeadlessPropsSource, props.render, partOptions(props));
}

/** The props a step button takes. */
export type NumberInputButtonProps = NumberInputPartProps & {
  /** Turns off this button alone: pressing, clicking or holding it doesn't step. */
  readonly disabled?: boolean | undefined;
};

function stepButton(part: "increment" | "decrement", component: string, props: NumberInputButtonProps): JSX.Element {
  const [local, rest] = splitProps(props, ["disabled", "children"]);
  const own = (state: Record<string, unknown>) => (local.disabled === true ? { ...state, disabled: true } : state);
  return usePart(
    useNumberInputHandle(component),
    part,
    () => ({
      ...rest,
      ...(local.disabled === true ? { disabled: true, "aria-disabled": "true", "data-disabled": "" } : {}),
      children: (state: Record<string, unknown>) =>
        typeof local.children === "function" ? local.children(own(state)) : local.children,
    }),
    props.render === undefined ? undefined : (renderProps, state) => props.render!(renderProps, own(state)),
    partOptions(props),
  );
}

/** Steps the value up; holding it repeats. Not in the tab order. */
export function NumberInputIncrement(props: NumberInputButtonProps): JSX.Element {
  return stepButton("increment", "NumberInputIncrement", props);
}

/** Steps the value down; holding it repeats. Not in the tab order. */
export function NumberInputDecrement(props: NumberInputButtonProps): JSX.Element {
  return stepButton("decrement", "NumberInputDecrement", props);
}

/** The props a scrub area takes. */
export type NumberInputScrubAreaProps = NumberInputPartProps & {
  /** Which way to drag: right and up increase. Horizontal by default. */
  readonly orientation?: "horizontal" | "vertical" | undefined;
  /** How far the pointer moves for one step, in CSS pixels. 2 by default. */
  readonly pixelsPerStep?: number | undefined;
  /** Connects a scrub area outside the number input. Inside it, it connects on its own. */
  readonly controller?: Controller<NumberInputApi> | undefined;
};

/**
 * Drag across it to change the value. Inside a `NumberInput` it drives that
 * one; outside, give it the number input's `controller`.
 */
export function NumberInputScrubArea(props: NumberInputScrubAreaProps): JSX.Element {
  const [local, rest] = splitProps(props, ["orientation", "pixelsPerStep", "controller", "children"]);
  const handle = useContext(NumberInputContext);
  const data = () => ({
    ...(local.orientation === undefined ? {} : { "data-orientation": local.orientation }),
    ...(local.pixelsPerStep === undefined ? {} : { "data-pixels-per-step": local.pixelsPerStep }),
  });
  if (handle !== undefined) {
    return usePart(
      handle,
      "scrub-area",
      () => ({
        ...rest,
        ...data(),
        children: (state: Record<string, unknown>) =>
          typeof local.children === "function" ? local.children(state) : local.children,
      }),
      props.render,
      partOptions(props),
    );
  }
  let element: HTMLElement | undefined;
  const children = local.children;
  return (
    <span
      data-orientation="horizontal"
      {...(rest as JSX.HTMLAttributes<HTMLSpanElement>)}
      {...data()}
      data-part="scrub-area"
      data-slot="number-input-scrub-area"
      style={{ "touch-action": "none", "user-select": "none", "-webkit-user-select": "none" }}
      ref={(node) => {
        element = node;
      }}
      onPointerDown={(event) => {
        if (local.controller !== undefined && element !== undefined) {
          local.controller.scrub(event, element);
        }
      }}
    >
      {typeof children === "function" ? children({}) : children}
    </span>
  );
}

/** Stands in for the mouse cursor while a scrub has the pointer locked. */
export function NumberInputScrubAreaCursor(props: NumberInputPartProps): JSX.Element {
  return usePart(
    useNumberInputHandle("NumberInputScrubAreaCursor"),
    "scrub-area-cursor",
    (() => props) as HeadlessPropsSource,
    props.render,
    partOptions(props),
  );
}

export type {
  NumberInputChangeDetails,
  NumberInputChangeReason,
  NumberInputCommitDetails,
  NumberInputFormat,
  NumberInputSetOptions,
} from "@bevelo/core/primitives/number-input";
