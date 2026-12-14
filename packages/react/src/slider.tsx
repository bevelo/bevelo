/**
 * @stable
 */
import { Fragment, createContext, createElement, useContext, useMemo, useRef } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { sliderPrimitive } from "@bevelo/core/primitives/slider";
import type {
  PrimitiveSliderApi,
  PrimitiveSliderOptions,
  PrimitiveSliderState,
  SliderChangeDetails,
  SliderCommitDetails,
  SliderFormat,
  SliderSetOptions,
} from "@bevelo/core/primitives/slider";
import { requireScope } from "./compound-helpers";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { FieldContext } from "./field-context";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

export type {
  SliderChangeDetails,
  SliderChangeReason,
  SliderCommitDetails,
  SliderFormat,
  SliderSetOptions,
} from "@bevelo/core/primitives/slider";

/** Moves and inspects a slider from outside it. */
export type SliderApi<Value extends number | number[] = number | number[]> = Omit<
  PrimitiveSliderApi,
  "value" | "getValue" | "setValue"
> & {
  readonly value: Value;
  getValue(): Value;
  /** Sets the value as a user would: clamped, snapped and sorted. */
  setValue(value: Value, options?: SliderSetOptions): boolean;
  /** Moves focus to a thumb, the first by default. */
  focus(thumb?: number): void;
};

/** Creates an imperative controller for a `Slider`. */
export function createSliderController<Value extends number | number[] = number | number[]>(): Controller<
  SliderApi<Value>
> {
  return createController<SliderApi<Value>>();
}

/** What a part's render function, function child, class name and style receive. */
export type SliderState = {
  readonly value: number | number[];
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly required: boolean;
  readonly invalid: boolean;
  readonly dragging: boolean;
  readonly orientation: "horizontal" | "vertical";
};

/** The state of one thumb: its own value and where it sits. */
export type SliderThumbState = Omit<SliderState, "value"> & {
  readonly index: number;
  readonly thumbValue: number;
  readonly percent: number;
};

/** The state of the value part: the formatted text, a range joined with an en dash. */
export type SliderValueState = SliderState & { readonly text: string };

/** The props one slider part takes. Class names and styles may be functions of its state. */
export type SliderPartProps<State = SliderState> = Omit<
  PartElementProps<State>,
  "children" | "className" | "style"
> & {
  children?: ReactNode | ((state: State) => ReactNode);
  render?: RenderProp<PartElementProps<State>, State> | undefined;
  className?: string | ((state: State) => string | undefined) | undefined;
  style?: CSSProperties | ((state: State) => CSSProperties | undefined) | undefined;
  ref?: Ref<HTMLElement> | undefined;
};

/** The props `Slider` takes: the options, the controller and the root element's props. */
export type SliderProps<Value extends number | number[] = number | number[]> = {
  [Key in Exclude<
    keyof PrimitiveSliderOptions,
    "value" | "defaultValue" | "onChange" | "onCommit" | "idSeed"
  >]?: PrimitiveSliderOptions[Key] | undefined;
} & {
  /** The value: a number for one thumb, or one number per thumb for a range. Pass it to control the slider. */
  value?: Value | undefined;
  /** The value at first, when uncontrolled. A form reset returns to it. */
  defaultValue?: Value | undefined;
  /** Every step of a drag or a key. `details.cancel()` keeps the current value. */
  onChange?: ((value: Value, details: SliderChangeDetails) => void) | undefined;
  /** Once an interaction that changed the value ends: the pointer lifts, the key comes up, or a screen reader adjusts it. */
  onCommit?: ((value: Value, details: SliderCommitDetails) => void) | undefined;
  format?: SliderFormat | undefined;
  controller?: Controller<SliderApi<Value>> | undefined;
} & SliderPartProps<SliderState>;

type SliderHandle = HeadlessHandle<PrimitiveSliderOptions, PrimitiveSliderState, PrimitiveSliderApi>;

const OPTION_KEYS = [
  "min",
  "max",
  "step",
  "largeStep",
  "minStepsBetweenThumbs",
  "value",
  "defaultValue",
  "disabled",
  "readOnly",
  "invalid",
  "required",
  "orientation",
  "label",
  "labelledBy",
  "name",
  "inputId",
  "form",
  "format",
  "locale",
  "onChange",
  "onCommit",
] as const;

/** The id of a thumb's input, as the primitive writes it. */
function thumbInputId(handle: SliderHandle, thumb: number): string {
  const inputId = handle.instance.options().inputId;
  return thumb === 0 && inputId !== undefined && inputId !== ""
    ? inputId
    : `${handle.instance.get().baseId}-thumb-${String(thumb)}`;
}

const SliderContext = /* @__PURE__ */ createContext<SliderHandle | null>(null);

function useSliderHandle(part: string): SliderHandle {
  return requireScope(useContext(SliderContext), part, "Slider");
}

/** The thumbs a slider of this value shows. */
function thumbCount(value: unknown): number {
  return Array.isArray(value) ? Math.max(1, value.length) : 1;
}

/** The parts a slider without children renders: the control, its track, the fill and one thumb per value. */
function DefaultParts(props: { readonly thumbs: number }): ReactElement {
  const thumbs: ReactNode[] = [];
  for (let index = 0; index < props.thumbs; index += 1) {
    thumbs.push(createElement(SliderThumb, { key: index, index }));
  }
  return createElement(
    SliderControl,
    null,
    createElement(SliderTrack, null, createElement(SliderIndicator, null), ...thumbs),
  );
}

/**
 * A slider: a group around one thumb, or several for a range.
 *
 * Without children it renders the control, the track, the fill and one thumb
 * per value. With children the host places `SliderControl`, `SliderTrack`,
 * `SliderIndicator`, `SliderThumb` and `SliderValue` itself. Either way the
 * root renders the hidden input the form submits.
 */
export function Slider<Value extends number | number[] = number | number[]>(
  props: SliderProps<Value>,
): ReactElement {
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
  // A range written as a fresh literal each render, like `value={[low, high]}`,
  // keeps the array it had while its numbers stay the same.
  const heldValue = useRef<unknown>(undefined);
  const given = options["value"];
  const held = heldValue.current;
  if (
    Array.isArray(given) &&
    Array.isArray(held) &&
    given.length === held.length &&
    given.every((item, index) => Object.is(item, held[index]))
  ) {
    options["value"] = held;
  } else {
    heldValue.current = given;
  }
  const field = useContext(FieldContext);
  const fieldState = field?.state as { readonly disabled?: boolean } | undefined;
  if (fieldState?.disabled === true && options["disabled"] === undefined) {
    options["disabled"] = true;
  }
  // Inside a field the first thumb takes the field's control id; outside one the host's `inputId` stands.
  if (field !== null) {
    options["inputId"] = field.api.controlId();
  }
  const handle = usePrimitive(sliderPrimitive, options as Partial<PrimitiveSliderOptions>) as SliderHandle;
  const controllerApi = useMemo(
    () =>
      Object.assign(Object.create(handle.api) as object, {
        focus: (thumb = 0) => {
          if (typeof document !== "undefined") {
            document.getElementById(thumbInputId(handle, thumb))?.focus();
          }
        },
      }) as SliderApi<Value>,
    [handle],
  );
  useControllerAttach(controller, controllerApi);

  const children =
    givenChildren ?? createElement(DefaultParts, { thumbs: thumbCount(rest["value"] ?? rest["defaultValue"]) });
  const hidden = usePart(handle, "input");
  return createElement(
    SliderContext.Provider,
    { value: handle },
    usePart(
      handle,
      "root",
      {
        ...element,
        children: (state: SliderState) =>
          createElement(Fragment, null, typeof children === "function" ? (children as (s: SliderState) => ReactNode)(state) : children, hidden),
      },
      resolveFunctionChildren<SliderState>(render),
    ),
  );
}

Slider.displayName = "Slider";

/** Where presses land. A press on the track moves the nearest thumb there. */
export function SliderControl(props: SliderPartProps): ReactNode {
  const { render, ...element } = props;
  return usePart(useSliderHandle("SliderControl"), "control", element as Record<string, unknown>, resolveFunctionChildren(render));
}

/** The rail the thumbs move along. Positions are percentages of it. */
export function SliderTrack(props: SliderPartProps): ReactNode {
  const { render, ...element } = props;
  return usePart(useSliderHandle("SliderTrack"), "track", element as Record<string, unknown>, resolveFunctionChildren(render));
}

/** The filled part of the track: up to a single thumb, or between a range's thumbs. */
export function SliderIndicator(props: SliderPartProps): ReactNode {
  const { render, ...element } = props;
  return usePart(useSliderHandle("SliderIndicator"), "fill", element as Record<string, unknown>, resolveFunctionChildren(render));
}

/** The kit's own name for the filled part; see {@link SliderIndicator}. */
export const SliderFill = SliderIndicator;

/**
 * A render function receives the part's props with a function child resolved,
 * the way the element path resolves it. Spread on an element with a live
 * function child would otherwise warn that a function is not a React child.
 */
function resolveFunctionChildren<State>(
  render: RenderProp<PartElementProps<State>, State> | undefined,
): RenderProp<PartElementProps<State>, State> | undefined {
  if (typeof render !== "function") {
    return render;
  }
  const renderFn = render;
  return (partProps, state) => {
    const value = (partProps as Record<string, unknown>)["children"];
    return renderFn(
      typeof value === "function"
        ? ({
            ...partProps,
            children: (value as (current: State) => ReactNode)(state),
          } as PartElementProps<State>)
        : partProps,
      state,
    );
  };
}

/** The props `SliderThumb` takes. */
export type SliderThumbProps = SliderPartProps<SliderThumbState> & {
  /** Which value the thumb shows, from 0. Give each thumb of a range its own. */
  readonly index?: number | undefined;
};

/**
 * A thumb, with the native range input that takes focus inside it. Its
 * `aria-label`, `aria-labelledby` and `aria-describedby` go to that input.
 */
export function SliderThumb(props: SliderThumbProps): ReactNode {
  const {
    index = 0,
    children,
    render,
    "aria-label": label,
    "aria-labelledby": labelledBy,
    "aria-describedby": describedBy,
    ...element
  } = props as SliderThumbProps & Record<string, unknown>;
  const handle = useSliderHandle("SliderThumb");
  const input = createElement(ThumbInput, {
    handle,
    index,
    label: label as string | undefined,
    labelledBy: labelledBy as string | undefined,
    describedBy: describedBy as string | undefined,
  });
  return usePart(
    handle,
    "thumb",
    {
      ...element,
      children: (state: SliderThumbState) =>
        createElement(Fragment, null, typeof children === "function" ? children(state) : children, input),
    },
    resolveFunctionChildren<SliderThumbState>(render),
    { index },
  );
}

/** The native range input inside a thumb. */
function ThumbInput(props: {
  readonly handle: SliderHandle;
  readonly index: number;
  readonly label: string | undefined;
  readonly labelledBy: string | undefined;
  readonly describedBy: string | undefined;
}): ReactNode {
  const named: Record<string, unknown> = {};
  if (props.label !== undefined) named["aria-label"] = props.label;
  if (props.labelledBy !== undefined) named["aria-labelledby"] = props.labelledBy;
  if (props.describedBy !== undefined) named["aria-describedby"] = props.describedBy;
  return usePart(props.handle, "thumb-input", named, undefined, { index: props.index });
}

/** The formatted value, a range joined with an en dash. Children replace it. */
export function SliderValue(props: SliderPartProps<SliderValueState>): ReactNode {
  const { render, children, ...element } = props;
  return usePart(
    useSliderHandle("SliderValue"),
    "value",
    {
      role: "status",
      ...element,
      children: (state: SliderValueState) => (children === undefined ? state.text : typeof children === "function" ? children(state) : children),
    },
    resolveFunctionChildren<SliderValueState>(render),
  );
}

// The compatibility names for this entry.
export * from "./compat/slider";
