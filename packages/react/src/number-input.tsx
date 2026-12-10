// A number input, on the headless kernel: a plain text field that holds a
// number, its step buttons, any number of scrub areas, and the hidden input
// the form submits. The primitive and its bindings own the value, the text,
// the keys, the press-and-hold repeat and the scrub.
//
// @stable — follows semver.

import { Fragment, cloneElement, createContext, createElement, isValidElement, useCallback, useContext, useMemo, useRef, useSyncExternalStore } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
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
import { requireScope } from "./compound-helpers";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { FieldContext, FieldNameContext } from "./field-context";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { useIsomorphicLayoutEffect } from "./primitive";
import type { PartElementProps, RenderProp } from "./primitive";

export type {
  NumberInputChangeDetails,
  NumberInputChangeReason,
  NumberInputCommitDetails,
  NumberInputFormat,
  NumberInputSetOptions,
} from "@bevelo/core/primitives/number-input";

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

/** Creates an imperative controller for a `NumberInput`. */
export function createNumberInputController(): Controller<NumberInputApi> {
  return createController<NumberInputApi>();
}

/** What a part's render function, function child, class name and style receive. */
export type NumberInputState = {
  readonly value: number | null;
  readonly text: string;
  readonly empty: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly required: boolean;
  readonly scrubbing: boolean;
};

/** A step button's state: whether it can't step, and whether the value is at its bound. */
export type NumberInputButtonState = NumberInputState & { readonly atBound: boolean };

/** The props one number input part takes. Children, class names and styles may be functions of its state. */
export type NumberInputPartProps<State = NumberInputState> = Omit<
  PartElementProps<State>,
  "children" | "className" | "style"
> & {
  children?: ReactNode | ((state: State) => ReactNode);
  render?: RenderProp<PartElementProps<State>, State> | undefined;
  className?: string | ((state: State) => string | undefined) | undefined;
  style?: CSSProperties | ((state: State) => CSSProperties | undefined) | undefined;
  ref?: Ref<HTMLElement> | undefined;
};

/** The props `NumberInput` takes: the options, the controller and the root element's props. */
export type NumberInputProps = {
  [Key in Exclude<
    keyof PrimitiveNumberInputOptions,
    "onChange" | "onCommit" | "idSeed" | "controlId"
  >]?: PrimitiveNumberInputOptions[Key] | undefined;
} & {
  /** Every change: as typed text becomes a valid number, and on every step. `details.cancel()` keeps the current value. */
  onChange?: ((value: number | null, details: NumberInputChangeDetails) => void) | undefined;
  /** Once an interaction that changed the value ends: typing is committed, a key or a button is released, or a scrub ends. */
  onCommit?: ((value: number | null, details: NumberInputCommitDetails) => void) | undefined;
  controller?: Controller<NumberInputApi> | undefined;
} & NumberInputPartProps;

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

const NumberInputContext = createContext<NumberInputHandle | null>(null);

function useNumberInputHandle(part: string): NumberInputHandle {
  return requireScope(useContext(NumberInputContext), part, "NumberInput");
}

/**
 * The number input a controller drives, so a part outside its tree — a scrub
 * area in a toolbar — reaches the mounted instance and its cursor does too.
 */
type ControllerTarget = {
  handle: NumberInputHandle | undefined;
  readonly listeners: Set<() => void>;
};

const controllerTargets = new WeakMap<object, ControllerTarget>();

function controllerTarget(controller: object): ControllerTarget {
  let target = controllerTargets.get(controller);
  if (target === undefined) {
    target = { handle: undefined, listeners: new Set() };
    controllerTargets.set(controller, target);
  }
  return target;
}

function useNumberInputTarget(controller: Controller<NumberInputApi> | undefined): NumberInputHandle | undefined {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (controller === undefined) {
        return () => {};
      }
      const target = controllerTarget(controller);
      target.listeners.add(onStoreChange);
      return () => {
        target.listeners.delete(onStoreChange);
      };
    },
    [controller],
  );
  const read = useCallback(
    () => (controller === undefined ? undefined : controllerTargets.get(controller)?.handle),
    [controller],
  );
  return useSyncExternalStore(subscribe, read, () => undefined);
}

function useNumberInputTargetEntry(
  controller: Controller<NumberInputApi> | undefined,
  handle: NumberInputHandle,
): void {
  useIsomorphicLayoutEffect(() => {
    if (controller === undefined) {
      return;
    }
    const target = controllerTarget(controller);
    target.handle = handle;
    for (const listener of target.listeners) {
      listener();
    }
    return () => {
      if (target.handle !== handle) {
        return;
      }
      target.handle = undefined;
      for (const listener of target.listeners) {
        listener();
      }
    };
  }, [controller, handle]);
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

/**
 * A number input. Without children it renders the decrement button, the
 * field and the increment button in a group. With children the host places
 * `NumberInputGroup`, `NumberInputControl`, the buttons and scrub areas
 * itself. Either way the root renders the hidden input the form submits.
 */
export function NumberInput(props: NumberInputProps): ReactElement {
  const {
    onChange,
    onCommit,
    controller,
    children: givenChildren,
    render,
    ...rest
  } = props;
  const options: Record<string, unknown> = {};
  const element: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(rest)) {
    if ((OPTION_KEYS as readonly string[]).includes(key)) {
      options[key] = value;
    } else {
      element[key] = value;
    }
  }
  if (onChange !== undefined) {
    options["onChange"] = onChange;
  }
  if (onCommit !== undefined) {
    options["onCommit"] = onCommit;
  }
  const field = useContext(FieldContext);
  const fieldName = useContext(FieldNameContext);
  const fieldState = field?.state as { readonly disabled?: boolean; readonly required?: boolean } | undefined;
  if (fieldState?.disabled === true && options["disabled"] === undefined) {
    options["disabled"] = true;
  }
  if (options["name"] === undefined && fieldName !== undefined) {
    options["name"] = fieldName;
  }
  options["controlId"] = field === null ? undefined : field.api.controlId();
  const handle = usePrimitive(numberInputPrimitive, options as Partial<PrimitiveNumberInputOptions>) as NumberInputHandle;
  const controllerApi = useMemo<NumberInputApi>(
    () => ({
      getValue: () => handle.api.getValue(),
      setValue: (value, setOptions) => handle.api.setValue(value, setOptions),
      increment: (stepOptions) => stepCall(handle.api, 1, stepOptions),
      decrement: (stepOptions) => stepCall(handle.api, -1, stepOptions),
      focus: () => focusNumberInput(handle.api),
      scrub: (event, area) => startNumberInputScrub(handle.api, event, area),
    }),
    [handle],
  );
  useControllerAttach(controller, controllerApi);
  useNumberInputTargetEntry(controller, handle);

  const children =
    givenChildren ??
    createElement(
      NumberInputGroup,
      null,
      createElement(NumberInputDecrement, null),
      createElement(NumberInputControl, null),
      createElement(NumberInputIncrement, null),
    );
  const hidden = usePart(handle, "input");
  return createElement(
    NumberInputContext.Provider,
    { value: handle },
    usePart(
      handle,
      "root",
      {
        ...element,
        children: (state: NumberInputState) =>
          createElement(
            Fragment,
            null,
            typeof children === "function" ? (children as (s: NumberInputState) => ReactNode)(state) : children,
            hidden,
          ),
      },
      render,
    ),
  );
}

NumberInput.displayName = "NumberInput";

/** Holds the field and its buttons. */
export function NumberInputGroup(props: NumberInputPartProps): ReactNode {
  const { render, ...element } = props;
  return usePart(useNumberInputHandle("NumberInputGroup"), "group", element as Record<string, unknown>, render);
}

/** The text field. It's named by a `FieldLabel`, or by its own `aria-label`. */
export function NumberInputControl(props: NumberInputPartProps): ReactNode {
  const { render, ...element } = props;
  return usePart(useNumberInputHandle("NumberInputControl"), "control", element as Record<string, unknown>, render);
}

/** The props a step button takes. */
export type NumberInputButtonProps = NumberInputPartProps<NumberInputButtonState> & {
  /** Turns off this button alone: pressing, clicking or holding it doesn't step. */
  readonly disabled?: boolean | undefined;
};

function StepButton(props: NumberInputButtonProps & { readonly part: "increment" | "decrement"; readonly component: string }): ReactNode {
  const { part, component, disabled, render, children, ...element } = props;
  const host = element as Record<string, unknown>;
  if (disabled === true) {
    host["disabled"] = true;
    host["aria-disabled"] = "true";
    host["data-disabled"] = "";
  }
  const own = (state: NumberInputButtonState): NumberInputButtonState =>
    disabled === true ? { ...state, disabled: true } : state;
  if (typeof host["className"] === "function") {
    const className = host["className"] as (state: NumberInputButtonState) => string | undefined;
    host["className"] = (state: NumberInputButtonState) => className(own(state));
  }
  if (typeof host["style"] === "function") {
    const style = host["style"] as (state: NumberInputButtonState) => CSSProperties | undefined;
    host["style"] = (state: NumberInputButtonState) => style(own(state));
  }
  return usePart(
    useNumberInputHandle(component),
    part,
    {
      ...host,
      children: (state: NumberInputButtonState) => (typeof children === "function" ? children(own(state)) : children),
    },
    (typeof render === "function"
      ? (renderProps: PartElementProps<NumberInputButtonState>, state: NumberInputButtonState) =>
          (render as (p: PartElementProps<NumberInputButtonState>, s: NumberInputButtonState) => ReactNode)(renderProps, own(state))
      : render),
  );
}

/** Steps the value up; holding it repeats. Not in the tab order. */
export function NumberInputIncrement(props: NumberInputButtonProps): ReactNode {
  return createElement(StepButton, { ...props, part: "increment", component: "NumberInputIncrement" });
}

/** Steps the value down; holding it repeats. Not in the tab order. */
export function NumberInputDecrement(props: NumberInputButtonProps): ReactNode {
  return createElement(StepButton, { ...props, part: "decrement", component: "NumberInputDecrement" });
}

/** The props a scrub area takes. */
export type NumberInputScrubAreaProps = NumberInputPartProps & {
  /** Which way to drag: right and up increase. Horizontal by default. */
  readonly orientation?: "horizontal" | "vertical" | undefined;
  /** How far the pointer moves for one step, in CSS pixels. 2 by default. */
  readonly pixelsPerStep?: number | undefined;
  /** Connects a scrub area outside the number input, like an icon in a toolbar. Inside it, it connects on its own. */
  readonly controller?: Controller<NumberInputApi> | undefined;
};

const SCRUB_STYLE: CSSProperties = { touchAction: "none", userSelect: "none", WebkitUserSelect: "none" };

/**
 * Drag across it to change the value, like a label in a design tool. Inside
 * a `NumberInput` it drives that one; outside, give it the number input's
 * `controller`.
 */
export function NumberInputScrubArea(props: NumberInputScrubAreaProps): ReactNode {
  const { orientation, pixelsPerStep, controller, render, ...element } = props;
  const handle = useContext(NumberInputContext);
  const target = useNumberInputTarget(controller);
  const host: Record<string, unknown> = {
    ...element,
    ...(orientation === undefined ? {} : { "data-orientation": orientation }),
    ...(pixelsPerStep === undefined ? {} : { "data-pixels-per-step": pixelsPerStep }),
  };
  if (handle !== null) {
    return createElement(InsideScrubArea, { handle, host, render });
  }
  // An outside area mounts before the number input it drives: until the
  // controller's target registers, it is a plain span, and then the mounted
  // instance's context reaches it and its cursor.
  if (target !== undefined) {
    return createElement(
      NumberInputContext.Provider,
      { value: target },
      createElement(InsideScrubArea, { handle: target, host, render }),
    );
  }
  return createElement(OutsideScrubArea, { host, render, controller });
}

function InsideScrubArea(props: {
  readonly handle: NumberInputHandle;
  readonly host: Record<string, unknown>;
  readonly render: NumberInputScrubAreaProps["render"];
}): ReactNode {
  return usePart(props.handle, "scrub-area", props.host, props.render);
}

/** A scrub area outside the number input, driving it through its controller. */
function OutsideScrubArea(props: {
  readonly host: Record<string, unknown>;
  readonly render: NumberInputScrubAreaProps["render"];
  readonly controller: Controller<NumberInputApi> | undefined;
}): ReactNode {
  const { host, render, controller } = props;
  const element = useRef<HTMLElement | null>(null);
  const { children, className, style, ref, ...rest } = host as {
    children?: ReactNode | ((state: NumberInputState) => ReactNode);
    className?: unknown;
    style?: unknown;
    ref?: Ref<HTMLElement>;
  } & Record<string, unknown>;
  const state: NumberInputState = {
    value: null,
    text: "",
    empty: true,
    disabled: false,
    readOnly: false,
    required: false,
    scrubbing: false,
  };
  const elementProps: Record<string, unknown> = {
    "data-orientation": "horizontal",
    ...rest,
    "data-part": "scrub-area",
    "data-slot": "number-input-scrub-area",
    className: typeof className === "function" ? (className as (s: NumberInputState) => string)(state) : className,
    style: { ...SCRUB_STYLE, ...((typeof style === "function" ? (style as (s: NumberInputState) => CSSProperties)(state) : style) as CSSProperties | undefined) },
    ref: (node: HTMLElement | null) => {
      element.current = node;
      if (typeof ref === "function") {
        ref(node);
      } else if (ref !== null && ref !== undefined) {
        (ref as { current: HTMLElement | null }).current = node;
      }
    },
    onPointerDown: (event: { nativeEvent: PointerEvent }) => {
      if (controller !== undefined && element.current !== null) {
        controller.scrub(event.nativeEvent, element.current);
      }
    },
    children: typeof children === "function" ? children(state) : children,
  };
  if (isValidElement(render)) {
    return cloneElement(render as ReactElement<Record<string, unknown>>, elementProps);
  }
  if (typeof render === "function") {
    return (render as (p: Record<string, unknown>, s: NumberInputState) => ReactNode)(elementProps, state);
  }
  return createElement("span", elementProps);
}

/** Stands in for the mouse cursor while a scrub has the pointer locked. */
export function NumberInputScrubAreaCursor(props: NumberInputPartProps): ReactNode {
  const handle = useContext(NumberInputContext);
  // A scrub area outside its number input renders before that mounts, with
  // no cursor yet; once the instance registers, its context arrives.
  if (handle === null) {
    return null;
  }
  return createElement(ScrubAreaCursorPart, { handle, props });
}

/** The cursor's part as its own component, so the part hooks are not skipped. */
function ScrubAreaCursorPart(props: {
  readonly handle: NumberInputHandle;
  readonly props: NumberInputPartProps;
}): ReactNode {
  const { render, ...element } = props.props;
  return usePart(props.handle, "scrub-area-cursor", element as Record<string, unknown>, render);
}

// The compatibility names for this entry.
export * from "./compat/number-input";
