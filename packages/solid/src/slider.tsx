// The Solid adapter for the slider primitive.
//
// The primitive owns the value, the range maths and the drag state. A binding
// owns the DOM input: it measures the host's root, translates pointer and key
// events into plain facts, and performs the focus/capture effects the primitive
// returns. Core never sees the element.
//
// The wrapper offers two surfaces, the same pair React offers:
//
// - `Slider` without children is the whole component: one role=slider element
//   with the track, fill, thumb and hidden form carrier inside it.
// - `Slider` with children is the composition root: it creates the instance and
//   publishes it, and renders nothing of its own. `SliderControl` places the
//   role=slider element; `SliderTrack`/`SliderFill`/`SliderIndicator`/
//   `SliderThumb`/`SliderValue` place the rest.
//
// `SliderRoot` is the same composition root under the name the other Solid parts
// surfaces use, for a host that prefers `Root` to a `Slider` that changes shape.
//
// @stable — follows semver.

import { createContext, splitProps, useContext } from "solid-js";
import type { JSX } from "solid-js";
import { sliderPrimitive } from "@bevelo/core/primitives/slider";
import type {
  PrimitiveSliderApi,
  PrimitiveSliderOptions,
  PrimitiveSliderState,
} from "@bevelo/core/primitives/slider";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type {
  HeadlessHandle,
  HeadlessPartRender,
  HeadlessPropsSource,
  PartOptions,
} from "./headless";

/**
 * `SliderProps` deliberately has no `children`: the whole component renders its
 * own content. A host that wants to place the parts writes `ComposedSliderProps`
 * (or simply passes them — `Slider` accepts them and switches paths).
 */
export type SliderProps = {
  min?: number;
  max?: number;
  step?: number;
  /** The host's value. A present value makes the slider controlled. */
  value?: number | undefined;
  /** Starting value when the host does not control it. */
  defaultValue?: number;
  disabled?: boolean;
  /** Keeps the thumb focusable and announced but refuses every value change. */
  readOnly?: boolean;
  /** Marks the slider invalid for stylesheets and assistive technology. */
  invalid?: boolean;
  orientation?: "horizontal" | "vertical";
  /** Accessible name for the thumb; becomes aria-label. */
  label?: string;
  /** Id of the host element that names the thumb; becomes aria-labelledby. */
  labelledBy?: string;
  /** Form field name; when present a hidden input submits the value. */
  name?: string;
  /** The id of a form elsewhere in the page that the hidden carrier joins. */
  form?: string;
  /** Receives the slider's api (`setValue`, `getValue`, `focus`, ...) while mounted. */
  controller?: Controller<SliderApi>;
  /** Reports every settled value; the host owns what follows while controlled. */
  onChange?: ((value: number) => void) | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<Record<string, unknown>>;
  /** The root element (role="slider"). */
  ref?: unknown;
  id?: string;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** The props a composed slider takes: the whole component's props, plus parts. */
export interface ComposedSliderProps extends SliderProps {
  children?: JSX.Element;
}

/** The props one slider part accepts. */
export type SliderPartProps = {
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

type SliderHandle = HeadlessHandle<
  PrimitiveSliderOptions,
  PrimitiveSliderState,
  PrimitiveSliderApi
>;

const OPTION_KEYS = [
  "min",
  "max",
  "step",
  "value",
  "defaultValue",
  "disabled",
  "readOnly",
  "invalid",
  "orientation",
  "label",
  "labelledBy",
  "name",
  "form",
  "controller",
  "onChange",
  "render",
] as const;

/** The imperative surface a controller carries: the primitive's api plus `getValue` and `focus`. */
export type SliderApi = PrimitiveSliderApi & {
  getValue(): number;
  /** Focuses the control (`role="slider"`). */
  focus(): void;
};

/** A controller for a `Slider`: its api, once the slider is mounted. */
export function createSliderController(): Controller<SliderApi> {
  return createController<SliderApi>();
}

/** The control element each composed slider's `SliderControl` rendered, for `focus`. */
const controls = new WeakMap<object, HTMLElement>();

/** Attaches the controller api for a handle whose control element `control` finds. */
function attachSliderController(
  controller: Controller<SliderApi> | undefined,
  handle: SliderHandle,
  control: () => HTMLElement | undefined,
): void {
  const kernel = handle.api;
  useControllerAttach(controller, {
    get value() {
      return kernel.value;
    },
    get dragging() {
      return kernel.dragging;
    },
    setValue: (next: number) => kernel.setValue(next),
    beginDrag: () => kernel.beginDrag(),
    endDrag: () => kernel.endDrag(),
    pointerDown: (input) => kernel.pointerDown(input),
    getValue: () => (handle.instance.get() as { value: number }).value,
    focus: () => control()?.focus(),
  } as SliderApi);
}

/** The primitive options for a props object, controlled names only when given. */
function sliderOptions(props: SliderProps): Partial<PrimitiveSliderOptions> {
  return {
    min: props.min ?? 0,
    max: props.max ?? 100,
    step: props.step ?? 1,
    defaultValue: props.defaultValue ?? 0,
    disabled: props.disabled === true,
    readOnly: props.readOnly === true,
    invalid: props.invalid === true,
    orientation: props.orientation ?? "horizontal",
    label: props.label ?? "",
    labelledBy: props.labelledBy ?? "",
    name: props.name ?? "",
    ...(props.value === undefined ? {} : { value: props.value }),
    ...(props.onChange === undefined ? {} : { onChange: props.onChange }),
  };
}

const SliderContext = createContext<SliderHandle | undefined>(undefined);

/** One callback ref for several: functions are called, boxes are written. */

/**
 * The whole component: one element, its own track, fill, thumb and form carrier.
 *
 * `children` is not part of this surface; a host that passed one to a whole
 * slider would get a compile error on `SliderProps` and no DOM child here.
 */
function SliderWhole(props: SliderProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);
  const handle = usePrimitive(sliderPrimitive, () => sliderOptions(local));

  const fill = usePart(handle, "fill");
  const track = usePart(handle, "track", () => ({ children: fill }));
  const thumb = usePart(handle, "thumb");
  const input = usePart(handle, "input", () => (local.form === undefined ? {} : { form: local.form }));
  let root: HTMLElement | undefined;
  attachSliderController(local.controller, handle as SliderHandle, () => root);
  // Built once: the parts follow the value themselves, so the root's children
  // are stable across a drag.
  const content = [track, thumb, input];

  return usePart(
    handle,
    "root",
    () => ({
      ...element,
      ref: (node: HTMLElement) => {
        root = node;
        const host = (element as Record<string, unknown>)["ref"];
        if (typeof host === "function") (host as (value: HTMLElement) => void)(node);
      },
      children: content,
    }),
    local.render,
  );
}

/**
 * The parts' root: an instance with no element of its own.
 *
 * `render` is accepted for prop compatibility with the whole component but has
 * nothing to replace here — the host owns every element through the parts — so it
 * is dropped.
 */
function SliderComposition(props: ComposedSliderProps): JSX.Element {
  const handle = usePrimitive(sliderPrimitive, () => sliderOptions(props));
  attachSliderController(props.controller, handle as SliderHandle, () => controls.get(handle));
  // The host's children are resolved by the Provider, under its owner, so a part
  // below sees the context even though Solid executes components eagerly.
  return (
    <SliderContext.Provider value={handle as SliderHandle}>
      {props.children}
    </SliderContext.Provider>
  );
}

/**
 * A slider, whole or composed.
 *
 * Whether the host wrote children decides the surface. Reading whether the props
 * object *has* a children key does not run the JSX getter, so the children are
 * created for the first time inside the Provider where the parts can see their
 * context.
 */
export function Slider(props: ComposedSliderProps): JSX.Element {
  if (!("children" in (props as Record<string, unknown>))) {
    return <SliderWhole {...(props as SliderProps)} />;
  }
  return <SliderComposition {...props} />;
}

/** The composition root, under the name the other Solid parts surfaces use. */
export function SliderRoot(props: ComposedSliderProps): JSX.Element {
  return <SliderComposition {...props} />;
}

/**
 * The handle a part reads, or a message that says how to give it one.
 *
 * A part outside its slider is a wiring mistake, not a state to render around;
 * the error names the part and the two ways to fix it.
 */
function useSliderHandle(part: string): SliderHandle {
  const handle = useContext(SliderContext);
  if (handle === undefined) {
    throw new Error(
      "<" +
        part +
        "> must be rendered inside <Slider> (the composition root that creates the instance), or be given the part's handle by a component that read it there.",
    );
  }
  return handle;
}

function partTag(props: SliderPartProps): string | undefined {
  const tag = props.tag;
  return typeof tag === "string" ? tag : undefined;
}

function partOptions(props: SliderPartProps): PartOptions | undefined {
  const tag = partTag(props);
  return tag === undefined ? undefined : { tag };
}

/**
 * The slider itself: the element the pointer and the keyboard act on.
 *
 * It is the root part, so it carries role=slider, the aria-value* attributes, the
 * tab stop and the drag listeners.
 */
export function SliderControl(props: SliderPartProps): JSX.Element {
  const handle = useSliderHandle("SliderControl");
  return usePart(
    handle,
    "root",
    (() => ({
      ...props,
      ref: (node: HTMLElement) => {
        controls.set(handle, node);
        const host = props.ref;
        if (typeof host === "function") (host as (value: HTMLElement) => void)(node);
      },
    })) as HeadlessPropsSource,
    props.render,
    partOptions(props),
  );
}

/** The rail the thumb moves along. */
export function SliderTrack(props: SliderPartProps): JSX.Element {
  return usePart(
    useSliderHandle("SliderTrack"),
    "track",
    (() => props) as HeadlessPropsSource,
    props.render,
    partOptions(props),
  );
}

/**
 * The filled part of the track.
 *
 * `SliderIndicator` and `SliderFill` (the name the kit's `data-part` markers
 * use) resolve to the same element.
 */
export function SliderIndicator(props: SliderPartProps): JSX.Element {
  return usePart(
    useSliderHandle("SliderIndicator"),
    "fill",
    (() => props) as HeadlessPropsSource,
    props.render,
    partOptions(props),
  );
}

/** The kit's own name for the filled part; see {@link SliderIndicator}. */
export function SliderFill(props: SliderPartProps): JSX.Element {
  return usePart(
    useSliderHandle("SliderFill"),
    "fill",
    (() => props) as HeadlessPropsSource,
    props.render,
    partOptions(props),
  );
}

/**
 * The thumb.
 *
 * It carries no role: role=slider and the aria-value* attributes stay on the
 * control, and `aria-hidden` keeps a screen reader off the decorative box.
 */
export function SliderThumb(props: SliderPartProps): JSX.Element {
  return usePart(
    useSliderHandle("SliderThumb"),
    "thumb",
    (() => props) as HeadlessPropsSource,
    props.render,
    partOptions(props),
  );
}

/**
 * The value, as text.
 *
 * The primitive's `value` part carries the number the control reports and
 * subscribes to it, so this stays in step with a drag and a key alike.
 */
export function SliderValue(props: SliderPartProps): JSX.Element {
  const handle = useSliderHandle("SliderValue");
  return usePart<{ value: number }>(
    handle,
    "value",
    {},
    (_partProps, state) => (
      <span
        class={props.class ?? props.className}
        style={props.style}
        data-slot="slider-value"
        data-value={state.value}
      >
        {state.value}
      </span>
    ),
  );
}
