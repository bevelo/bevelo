/**
 * @stable
 */
import { Fragment, createContext, createElement, isValidElement, useContext } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { sliderPrimitive } from "@ui-kit/core/primitives/slider";
import type {
  PrimitiveSliderApi,
  PrimitiveSliderOptions,
  PrimitiveSliderState,
} from "@ui-kit/core/primitives/slider";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { mergeRefs } from "./primitive";
import type { PartElementProps, PartHostProps, PrimitiveState, RenderProp } from "./primitive";
import { useSliderBinding } from "./slider-binding";

/**
 * `onChange` is the canonical schema name; the kit's older `onValueChange` still
 * works as an alias.
 *
 * The schema names the event once (@ui-kit/core's ./event-names) and the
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
  /** Reports every settled value; the host owns what follows while controlled. */
  onChange?: ((value: number) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ((value: number) => void) | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  /** The root element (role="slider"). */
  ref?: Ref<HTMLElement> | { current: HTMLElement | null } | null;
  id?: string;
  className?: string;
  style?: CSSProperties;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/**
 * The props a composed slider takes: the whole component's props, plus the parts
 * it places itself.
 */
export interface ComposedSliderProps extends SliderProps {
  children?: ReactNode;
}

/** The props one slider part accepts. */
export type SliderPartProps = PartHostProps<PrimitiveState>;

type SliderHandle = HeadlessHandle<
  PrimitiveSliderOptions,
  PrimitiveSliderState,
  PrimitiveSliderApi
>;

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
    ...(props.onValueChange === undefined ? {} : { onValueChange: props.onValueChange }),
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
export function Slider(props: ComposedSliderProps): ReactElement {
  if (!hasSliderParts(props.children)) {
    return createElement(SliderWhole, props as SliderProps);
  }
  return createElement(SliderComposition, props);
}

Slider.displayName = "Slider";

/** The whole component: the primitive's root with its own track, thumb and form. */
function SliderWhole(props: SliderProps): ReactElement {
  const {
    min: _min,
    max: _max,
    step: _step,
    value: _value,
    defaultValue: _defaultValue,
    disabled: _disabled,
    readOnly: _readOnly,
    invalid: _invalid,
    orientation: _orientation,
    label: _label,
    labelledBy: _labelledBy,
    name: _name,
    onChange: _onChange,
    onValueChange: _onValueChange,
    render,
    ref: hostRef,
    ...element
  } = props as SliderProps & { children?: ReactNode };
  const handle = usePrimitive(sliderPrimitive, sliderOptions(props));
  const binding = useSliderBinding(handle);

  const fill = usePart(handle, "fill");
  const track = usePart(handle, "track", { children: fill });
  const thumb = usePart(handle, "thumb");
  const input = usePart(handle, "input");

  return usePart(
    handle,
    "root",
    {
      ...element,
      ref: mergeRefs(binding.ref, hostRef),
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
  const { children, render: _render, ...options } = props;
  const handle = usePrimitive(sliderPrimitive, sliderOptions(options as SliderProps));
  return createElement(SliderContext.Provider, { value: handle as SliderHandle }, children);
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
  const binding = useSliderBinding(handle);
  return usePart(
    handle,
    "root",
    { ...element, ref: mergeRefs(binding.ref, hostRef as Ref<unknown>) } as Record<string, unknown>,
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
export function SliderThumb(props: SliderPartProps): ReactNode {
  const { render, ...element } = props;
  return usePart(useSliderHandle("SliderThumb"), "thumb", element as Record<string, unknown>, render);
}

/**
 * The value, as text.
 *
 * The primitive's `value` part carries the number the control reports and
 * subscribes to it, so this stays in step with a drag and a key alike.
 */
export function SliderValue(props: SliderPartProps): ReactNode {
  const handle = useSliderHandle("SliderValue");
  const { className, style } = props;
  return usePart<{ value: number }>(
    handle,
    "value",
    {},
    (_partProps, state) =>
      createElement(
        "span",
        { className, style, "data-slot": "slider-value", "data-value": state.value },
        state.value,
      ),
  );
}
