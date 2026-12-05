// The Solid adapter for the slider primitive: a group around one thumb, or
// several for a range. Each thumb holds the native range input that takes
// focus; the primitive and core's bindings own the value, the keys and the drag.
//
// Without children `Slider` renders the control, the track, the fill and one
// thumb per value. With children the host places `SliderControl`,
// `SliderTrack`, `SliderIndicator`, `SliderThumb` and `SliderValue` itself.
// Either way the root renders the hidden input the form submits.
// `SliderRoot` is the same component under the name the other Solid parts
// surfaces use.
//
// @stable — follows semver.

import { createContext, splitProps, useContext } from "solid-js";
import type { JSX } from "solid-js";
import { sliderPrimitive } from "@bevelo/core/primitives/slider";
import type {
  PrimitiveSliderApi,
  PrimitiveSliderOptions,
  PrimitiveSliderState,
  SliderChangeDetails,
  SliderCommitDetails,
  SliderSetOptions,
} from "@bevelo/core/primitives/slider";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { FieldContext } from "./field-context";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender, HeadlessPropsSource, PartOptions } from "./headless";

/** Moves and inspects a slider from outside it. */
export type SliderApi = Omit<PrimitiveSliderApi, "setValue"> & {
  setValue(value: number | number[], options?: SliderSetOptions): boolean;
  /** Moves focus to a thumb, the first by default. */
  focus(thumb?: number): void;
};

/** A controller for a `Slider`: its api, once the slider is mounted. */
export function createSliderController(): Controller<SliderApi> {
  return createController<SliderApi>();
}

/** The props `Slider` takes: the options, the controller and the root element's props. */
export type SliderProps = Omit<PrimitiveSliderOptions, "onChange" | "onCommit" | "idSeed" | "inputId"> & {
  onChange?: ((value: number | number[], details: SliderChangeDetails) => void) | undefined;
  onCommit?: ((value: number | number[], details: SliderCommitDetails) => void) | undefined;
  /** Receives the slider's api while mounted. */
  controller?: Controller<SliderApi> | undefined;
  /** The parts, placed by the host. Without them the slider renders its own. */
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
  "form",
  "format",
  "locale",
  "onChange",
  "onCommit",
] as const;

const SliderContext = createContext<SliderHandle | undefined>(undefined);

function useSliderHandle(part: string): SliderHandle {
  const handle = useContext(SliderContext);
  if (handle === undefined) {
    throw new Error(`<${part}> must be rendered inside <Slider>.`);
  }
  return handle;
}

function partOptions(props: SliderPartProps, extra?: PartOptions): PartOptions | undefined {
  const tag = typeof props.tag === "string" ? props.tag : undefined;
  if (tag === undefined) {
    return extra;
  }
  return { ...extra, tag };
}

function thumbInputId(handle: SliderHandle, thumb: number): string {
  const inputId = handle.instance.options().inputId;
  return thumb === 0 && inputId !== undefined && inputId !== ""
    ? inputId
    : `${handle.instance.get().baseId}-thumb-${String(thumb)}`;
}

/** The parts a slider without children renders. */
function DefaultParts(props: { readonly thumbs: number }): JSX.Element {
  const thumbs = Array.from({ length: props.thumbs }, (_, index) => <SliderThumb index={index} />);
  return (
    <SliderControl>
      <SliderTrack>
        <SliderIndicator />
        {thumbs}
      </SliderTrack>
    </SliderControl>
  );
}

/** A slider: a group around one thumb, or several for a range. */
export function Slider(props: SliderProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);
  const [own, rest] = splitProps(element, ["controller", "children", "render"]);
  const field = useContext(FieldContext);
  const handle = usePrimitive(sliderPrimitive, () => ({
    ...local,
    ...(local.disabled === undefined && (field?.instance.get() as { disabled?: boolean } | undefined)?.disabled === true
      ? { disabled: true }
      : {}),
    inputId: field === undefined ? undefined : field.api.controlId(),
  })) as SliderHandle;
  useControllerAttach(own.controller, Object.assign(Object.create(handle.api) as object, {
    focus: (thumb = 0) => {
      if (typeof document !== "undefined") {
        document.getElementById(thumbInputId(handle, thumb))?.focus();
      }
    },
  }) as SliderApi);
  const hidden = usePart(handle, "input");
  const thumbs = (): number => {
    const value = local.value ?? local.defaultValue;
    return Array.isArray(value) ? Math.max(1, value.length) : 1;
  };
  return (
    <SliderContext.Provider value={handle}>
      {usePart(
        handle,
        "root",
        () => ({
          ...rest,
          get children() {
            return [own.children ?? <DefaultParts thumbs={thumbs()} />, hidden];
          },
        }),
        own.render,
      )}
    </SliderContext.Provider>
  );
}

/** The same component under the name the other Solid parts surfaces use. */
export const SliderRoot = Slider;

/** Where presses land. A press on the track moves the nearest thumb there. */
export function SliderControl(props: SliderPartProps): JSX.Element {
  return usePart(useSliderHandle("SliderControl"), "control", (() => props) as HeadlessPropsSource, props.render, partOptions(props));
}

/** The rail the thumbs move along. */
export function SliderTrack(props: SliderPartProps): JSX.Element {
  return usePart(useSliderHandle("SliderTrack"), "track", (() => props) as HeadlessPropsSource, props.render, partOptions(props));
}

/** The filled part of the track: up to a single thumb, or between a range's thumbs. */
export function SliderIndicator(props: SliderPartProps): JSX.Element {
  return usePart(useSliderHandle("SliderIndicator"), "fill", (() => props) as HeadlessPropsSource, props.render, partOptions(props));
}

/** The kit's own name for the filled part; see {@link SliderIndicator}. */
export const SliderFill = SliderIndicator;

/**
 * A thumb, with the native range input that takes focus inside it. Its
 * `aria-label`, `aria-labelledby` and `aria-describedby` go to that input.
 */
export function SliderThumb(props: SliderPartProps & { readonly index?: number }): JSX.Element {
  const handle = useSliderHandle("SliderThumb");
  const [named, local, rest] = splitProps(props, ["aria-label", "aria-labelledby", "aria-describedby"], ["index", "children"]);
  const index = (): number => local.index ?? 0;
  const input = usePart(handle, "thumb-input", () => ({ ...named }), undefined, { index: index() });
  return usePart(
    handle,
    "thumb",
    () => ({
      ...rest,
      children: (state: Record<string, unknown>) => [
        typeof local.children === "function" ? local.children(state) : local.children,
        input,
      ],
    }),
    props.render,
    partOptions(props, { index: index() }),
  );
}

/** The formatted value, a range joined with an en dash. Children replace it. */
export function SliderValue(props: SliderPartProps): JSX.Element {
  const [local, rest] = splitProps(props, ["children"]);
  return usePart(
    useSliderHandle("SliderValue"),
    "value",
    () => ({
      ...rest,
      children: (state: Record<string, unknown>) =>
        local.children === undefined
          ? (state["text"] as string)
          : typeof local.children === "function"
            ? local.children(state)
            : local.children,
    }),
    props.render,
    partOptions(props),
  );
}
