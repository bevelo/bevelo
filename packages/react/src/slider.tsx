/**
 * @stable
 */
import { Fragment, createContext, createElement, isValidElement, useContext, useMemo, useRef } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { sliderPrimitive } from "@bevelo/core/primitives/slider";
import type {
  PrimitiveSliderApi,
  PrimitiveSliderOptions,
  PrimitiveSliderState,
} from "@bevelo/core/primitives/slider";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import { renderElement } from "./primitive";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, PartHostProps, PrimitiveState, RenderProp } from "./primitive";

/** Imperative handle attached to a mounted `Slider`. */
export type SliderApi = PrimitiveSliderApi & {
  focus(): void;
  getValue(): number;
};

/** Creates an imperative controller for a `Slider`. */
export function createSliderController<_Value = number>(): Controller<SliderApi> {
  return createController<SliderApi>();
}

/** Bivariant slider value handler supporting single and range sliders cleanly. */
export type SliderValueHandler = {
  bivarianceHack(value: number | number[]): void;
}["bivarianceHack"];

/**
 * `onChange` is the canonical schema name; the kit's older `onValueChange` still
 * works as an alias.
 *
 * The schema names the event once (@bevelo/core's ./event-names) and the
 * primitive kernel folds the alias onto it, so the wrapper needs no event map: a
 * host writes either name and gets one call per gesture.
 *
 * `SliderProps` deliberately has no `children`: the whole component renders its
 * own track, fill and thumb, and passing JSX does not silently turn it into a
 * composition root. A host that wants to place the parts writes
 * `ComposedSliderProps` (or simply passes them — `Slider` accepts them and
 * switches paths).
 */
export type SliderProps = {
  min?: number | undefined;
  max?: number | undefined;
  step?: number | undefined;
  largeStep?: number | undefined;
  minStepsBetweenValues?: number | undefined;
  minStepsBetweenThumbs?: number | undefined;
  /** The host's value. A present value makes the slider controlled. */
  value?: number | undefined;
  /** Starting value when the host does not control it. */
  defaultValue?: number | undefined;
  disabled?: boolean | undefined;
  /** Keeps the thumb focusable and announced but refuses every value change. */
  readOnly?: boolean | undefined;
  /** Marks the slider invalid for stylesheets and assistive technology. */
  invalid?: boolean | undefined;
  required?: boolean | undefined;
  orientation?: "horizontal" | "vertical" | undefined;
  /** Accessible name for the thumb; becomes aria-label. */
  label?: string | undefined;
  /** Id of the host element that names the thumb; becomes aria-labelledby. */
  labelledBy?: string | undefined;
  /** Form field name; when present a hidden input submits the value. */
  name?: string | undefined;
  form?: string | undefined;
  locale?: string | undefined;
  format?: Intl.NumberFormatOptions | ((value: number) => string) | undefined;
  controller?: Controller<SliderApi> | undefined;
  /** Reports every settled value; the host owns what follows while controlled. */
  onChange?: ((value: number) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ((value: number) => void) | undefined;
  onValueCommit?: SliderValueHandler | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  /** The root element (role="slider"). */
  ref?: Ref<HTMLElement> | { current: HTMLElement | null } | null | undefined;
  id?: string | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/**
 * The props a composed slider takes: the whole component's props, plus the parts
 * it places itself, and multi-thumb range arrays.
 */
export interface ComposedSliderProps
  extends Omit<SliderProps, "value" | "defaultValue" | "onChange" | "onValueChange"> {
  children?: ReactNode;
  value?: number | readonly number[] | undefined;
  defaultValue?: number | readonly number[] | undefined;
  onChange?: SliderValueHandler | undefined;
  onValueChange?: SliderValueHandler | undefined;
}

/** The props one slider part accepts. */
export type SliderPartProps = PartHostProps<PrimitiveState>;

type SliderHandle = HeadlessHandle<
  PrimitiveSliderOptions,
  PrimitiveSliderState,
  PrimitiveSliderApi
>;

/** The primitive options for a props object, controlled names only when given. */
function sliderOptions(props: ComposedSliderProps): Partial<PrimitiveSliderOptions> {
  const numericDefault =
    typeof props.defaultValue === "number" ? props.defaultValue : props.defaultValue?.[0] ?? 0;
  const numericValue =
    props.value === undefined
      ? undefined
      : typeof props.value === "number"
        ? props.value
        : props.value[0];
  return {
    min: props.min ?? 0,
    max: props.max ?? 100,
    step: props.step ?? 1,
    defaultValue: numericDefault,
    disabled: props.disabled === true,
    readOnly: props.readOnly === true,
    invalid: props.invalid === true,
    orientation: props.orientation ?? "horizontal",
    label: props.label ?? "",
    labelledBy: props.labelledBy ?? "",
    name: props.name ?? "",
    ...(numericValue === undefined ? {} : { value: numericValue }),
    ...(props.onChange === undefined ? {} : { onChange: props.onChange as unknown as (value: number) => void }),
    ...(props.onValueChange === undefined ? {} : { onValueChange: props.onValueChange as unknown as (value: number) => void }),
  };
}

/** The name of the context a slider's parts read their handle from. */

/** Whether a node tree holds one of this family's parts. */
function hasSliderParts(node: ReactNode): boolean {
  if (Array.isArray(node)) {
    return node.some((child) => hasSliderParts(child as ReactNode));
  }
  if (!isValidElement(node)) {
    return false;
  }
  if (node.type === Fragment) {
    return hasSliderParts((node.props as { children?: ReactNode }).children);
  }
  return SLIDER_PARTS.has(node.type);
}

/**
 * The parts this family owns.
 *
 * Composition is switched on by a part in the children, not by children in
 * general: a component whose primitive renders its own content has never taken
 * children, and a host that passed one anyway must not silently get a different
 * component. The set is compared by identity, so another family's part (or a
 * clashing import) cannot switch this one.
 */
const SLIDER_PARTS: ReadonlySet<unknown> = new Set<unknown>([
  SliderControl,
  SliderTrack,
  SliderIndicator,
  SliderFill,
  SliderThumb,
  SliderValue,
]);

const SliderContext = createContext<SliderHandle | null>(null);

/**
 * A slider, composed out of the parts the host places.
 *
 * Without parts among the children this is the whole component, unchanged: one
 * element with the track, fill and thumb inside it. With a part it is only the
 * composition root — it creates the instance and publishes it to the parts below,
 * and renders nothing of its own — so `<SliderControl>` decides where the
 * role=slider element goes and `<SliderTrack>`/`<SliderThumb>` decide what is
 * inside it. The two paths never overlap in one tree, so the switch is a branch
 * on the props, not conditional hooks.
 */
export function Slider(props: SliderProps): ReactElement;
export function Slider(props: SliderProps & { readonly children?: ReactNode }): ReactElement;
export function Slider(
  props: Omit<SliderProps, "value" | "defaultValue" | "onChange" | "onValueChange"> & {
    readonly children?: ReactNode;
    readonly value?: readonly number[] | undefined;
    readonly defaultValue?: readonly number[] | undefined;
    readonly onChange?: ((value: number[]) => void) | undefined;
    readonly onValueChange?: ((value: number[]) => void) | undefined;
  },
): ReactElement;
export function Slider(props: ComposedSliderProps): ReactElement;
export function Slider(props: ComposedSliderProps): ReactElement {
  if (!hasSliderParts(props.children)) {
    return createElement(SliderWhole, props as SliderProps);
  }
  return createElement(SliderComposition, props);
}

Slider.displayName = "Slider";

/** The whole component: the primitive's root with its own track, thumb and form. */
function SliderWhole(props: ComposedSliderProps): ReactElement {
  const {
    min: _min,
    max: _max,
    step: _step,
    largeStep: _ls,
    minStepsBetweenValues: _msbv,
    minStepsBetweenThumbs: _msbt,
    value: _value,
    defaultValue: _defaultValue,
    disabled: _disabled,
    readOnly: _readOnly,
    invalid: _invalid,
    required: _req,
    orientation: _orientation,
    label: _label,
    labelledBy: _labelledBy,
    name: _name,
    form: _form,
    locale: _locale,
    format: _format,
    controller: _ctrl,
    onChange: _onChange,
    onValueChange: _onValueChange,
    onValueCommit: _ovc,
    render,
    ref: hostRef,
    ...element
  } = props as SliderProps & { children?: ReactNode };
  const handle = usePrimitive(sliderPrimitive, sliderOptions(props));
  const controlElRef = useRef<HTMLElement | null>(null);
  const controllerApi = useMemo<SliderApi>(
    () => ({
      ...handle.api,
      focus: () => controlElRef.current?.focus(),
      getValue: () => (handle.state as { value: number }).value,
    }),
    [handle],
  );
  useControllerAttach(props.controller, controllerApi);

  const fill = usePart(handle, "fill");
  const track = usePart(handle, "track", { children: fill });
  const thumb = usePart(handle, "thumb");
  const input = usePart(handle, "input");

  return usePart(
    handle,
    "root",
    {
      ...element,
      ref: (node: HTMLElement | null) => {
        controlElRef.current = node;
        if (typeof hostRef === "function") hostRef(node);
        else if (hostRef && typeof hostRef === "object") (hostRef as { current: HTMLElement | null }).current = node;
      },
      children: createElement(Fragment, null, track, thumb, input),
    },
    render as never,
  ) as ReactElement;
}

/**
 * The parts' root: an instance with no element of its own.
 *
 * `render` is accepted for prop compatibility with the whole component but has
 * nothing to replace here — the host owns every element through the parts — so it
 * is dropped rather than silently changing what the parts render.
 */
function SliderComposition(props: ComposedSliderProps): ReactElement {
  const {
    children,
    render: _render,
    controller,
    min: _min,
    max: _max,
    step: _step,
    largeStep: _ls,
    minStepsBetweenValues: _msbv,
    minStepsBetweenThumbs: _msbt,
    value: _value,
    defaultValue: _defaultValue,
    disabled: _disabled,
    readOnly: _readOnly,
    invalid: _invalid,
    required: _req,
    orientation: _orientation,
    label: _label,
    labelledBy: _labelledBy,
    name: _name,
    form: _form,
    locale: _locale,
    format: _format,
    onChange: _onChange,
    onValueChange: _onValueChange,
    onValueCommit: _ovc,
    ...domProps
  } = props;
  const handle = usePrimitive(sliderPrimitive, sliderOptions(props));
  const controllerApi = useMemo<SliderApi>(
    () => ({
      ...handle.api,
      focus: () => {
        if (typeof document !== "undefined") {
          document.querySelector<HTMLElement>('[role="slider"]')?.focus();
        }
      },
      getValue: () => (handle.state as { value: number }).value,
    }),
    [handle],
  );
  useControllerAttach(controller, controllerApi);
  const body = createElement(SliderContext.Provider, { value: handle as SliderHandle }, children);
  if (Object.keys(domProps).length === 0) {
    return body;
  }
  return createElement("div", { "data-slot": "slider-root", ...domProps }, body);
}

/**
 * The handle a part reads, or a message that says how to give it one.
 *
 * A part outside its slider is a wiring mistake, not a state to render around;
 * the error names the part and the two ways to fix it.
 */
function useSliderHandle(part: string): SliderHandle {
  const handle = useContext(SliderContext);
  if (handle === null) {
    throw new Error(
      "<" +
        part +
        "> must be rendered inside <Slider> (the composition root that creates the instance), or be given the part's handle by a component that read it there.",
    );
  }
  return handle;
}

/**
 * The slider itself: the element the pointer and the keyboard act on.
 *
 * It is the root part, so it carries role=slider, the aria-value* attributes, the
 * tab stop and the binding's input listeners. The binding measures this element
 * and turns the measurement into plain facts before the primitive sees input.
 */
export function SliderControl(props: SliderPartProps): ReactNode {
  const { render, ref: hostRef, ...element } = props;
  const handle = useSliderHandle("SliderControl");
  return usePart(
    handle,
    "root",
    { ...element, ref: hostRef as Ref<unknown> } as Record<string, unknown>,
    render,
  );
}

/** The rail the thumb moves along. */
export function SliderTrack(props: SliderPartProps): ReactNode {
  const { render, ...element } = props;
  return usePart(useSliderHandle("SliderTrack"), "track", element as Record<string, unknown>, render);
}

/**
 * The filled part of the track.
 *
 * "Indicator" is the reference's name for it and "fill" is the name the kit's own
 * `data-part` markers use; both resolve to the same element, so a host that comes
 * from either side keeps its import.
 */
export function SliderIndicator(props: SliderPartProps): ReactNode {
  const { render, ...element } = props;
  return usePart(useSliderHandle("SliderIndicator"), "fill", element as Record<string, unknown>, render);
}

/** The kit's own name for the filled part; see {@link SliderIndicator}. */
export function SliderFill(props: SliderPartProps): ReactNode {
  const { render, ...element } = props;
  return usePart(useSliderHandle("SliderFill"), "fill", element as Record<string, unknown>, render);
}

/**
 * The thumb.
 *
 * It carries no role: role=slider and the aria-value* attributes stay on the
 * control, and `aria-hidden` keeps a screen reader off the decorative box. The
 * position is `data-percent`, which the stylesheet turns into an offset, so a
 * host that replaces the element keeps the geometry without recomputing it.
 */
export function SliderThumb(
  props: Omit<SliderPartProps, "children"> & {
    readonly index?: number | undefined;
    readonly children?:
      | ReactNode
      | ((state: PrimitiveState & { readonly thumbValue: number; readonly percent: number }) => ReactNode);
  },
): ReactNode {
  const { render, index: _index, children, ...element } = props;
  const handle = useSliderHandle("SliderThumb");
  const thumbState = handle.state as unknown as PrimitiveState & {
    readonly value: number;
    readonly percent?: number;
  };
  const resolvedChildren =
    typeof children === "function"
      ? children({
          ...thumbState,
          thumbValue: thumbState.value ?? 0,
          percent: thumbState.percent ?? 0,
        })
      : children;
  const hasAccessibleName =
    typeof element["aria-label"] === "string" ||
    typeof element["aria-labelledby"] === "string";
  return usePart(
    handle,
    "thumb",
    { ...element, ...(resolvedChildren === undefined ? {} : { children: resolvedChildren }) } as Record<string, unknown>,
    (hasAccessibleName
      ? (partProps: Record<string, unknown>, state: PrimitiveState) => {
          const { ["aria-hidden"]: _hidden, ...rest } = partProps;
          return renderElement("span", rest as PartElementProps<PrimitiveState>, render as never, state);
        }
      : render) as never,
  );
}

/**
 * The value, as text.
 *
 * The primitive's `value` part carries the number the control reports and
 * subscribes to it, so this stays in step with a drag and a key alike.
 */
export function SliderValue(
  props: Omit<SliderPartProps, "children"> & {
    readonly children?:
      | ReactNode
      | ((state: { readonly value: number; readonly text: string }) => ReactNode);
  },
): ReactNode {
  const handle = useSliderHandle("SliderValue");
  const { className, style, children } = props;
  return usePart<{ value: number }>(
    handle,
    "value",
    {},
    (_partProps, state) => {
      const display =
        typeof children === "function"
          ? children({ value: state.value, text: String(state.value) })
          : children ?? state.value;
      return createElement(
        "span",
        { className, style, "data-slot": "slider-value", "data-value": state.value },
        display,
      );
    },
  );
}
