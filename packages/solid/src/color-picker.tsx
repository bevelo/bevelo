// The Solid adapter for the colour picker, including the twelve-part composition
// surface the React wrapper has.
//
// `colorPickerPrimitive` owns the colour, the open value and every part's
// attributes and listeners — the pad drags included, through `api.pressSquare` /
// `pressHue` / `pressAlpha`, and the keyboard contract. Solid owns the elements:
// the portal, the dismissals, the positioning against the trigger and the focus
// hand-in are here because the kernel is DOM-free.
//
// Two shapes:
//
// - Without children the whole component is the convenience form: a trigger
//   holding the swatch, its formatted value beside it, and a portalled panel
//   with the square, the hue track, the hex field, the presets and a preview.
// - With children it is the composition root: an instance published to the
//   twelve `ColorPicker*` parts, rendering the kit's group box and no trigger or
//   panel at all.
//
// The one place Solid cannot match React is how a composed picker learns its
// presets. React scans its children (element objects are inert descriptions);
// Solid children are getters that *create* the part components, so reading them
// before the provider exists would throw. Here the presets are the `presets`
// prop, and a `ColorPickerSwatchItem` whose value is not in that list says so —
// a host composing a palette writes the list on the picker.
//
// @stable — follows semver.

import { For, Show, createContext, createMemo, useContext } from "solid-js";
import type { JSX } from "solid-js";
import { formatColor, hexToRgb, parseColor, rgbToHsv } from "@bevelo/core";
import type { ColorFormat } from "@bevelo/core";
import { colorPickerPrimitive } from "@bevelo/core/primitives/color-picker";
import type {
  PrimitiveColorPickerApi,
  PrimitiveColorPickerOptions,
  PrimitiveColorPickerState,
} from "@bevelo/core/primitives/color-picker";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender, PartOptions } from "./headless";
import { hostProps } from "./headless-props";

/** The root part's state, as the whole component reads it. */
interface ColorPickerRootState {
  readonly open: boolean;
  readonly disabled: boolean;
  readonly composed: boolean;
  readonly value: string;
  readonly color: string;
  readonly format: ColorFormat;
  readonly state: "open" | "closed";
}

/** What the whole component's `ref` receives. */
// Shared with every omitting render: the kernel diffs payloads by identity,
// so a fresh fallback array would resynchronize state every pass.
const EMPTY_PRESETS: readonly never[] = [];

export interface ColorPickerHandle {
  readonly api: PrimitiveColorPickerApi;
  readonly element: HTMLElement | null;
}

export interface ColorPickerProps {
  /** Controlled hex colour. Left out, the picker keeps its own copy. */
  value?: string;
  /** Starting colour when the host does not control it. */
  defaultValue?: string;
  /** How the trigger and the field write the colour out. */
  format?: ColorFormat;
  disabled?: boolean;
  /** Accessible name for the trigger, and the stem of the panel's name. */
  label?: string;
  /** Swatches offered at the bottom of the panel, and in the composed form. */
  presets?: readonly string[];
  /** The composition switch, set by the root; inferred normally. */
  parts?: boolean;
  /** Reports the colour a gesture produced, as a normalized hex string. */
  onChange?: (value: string) => void;
  /** Solid's class spelling. */
  class?: string;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<ColorPickerRootState>;
  /** Solid's ref channel: the api plus the root element, once it exists. */
  ref?: (handle: ColorPickerHandle | null) => void;
  /** Receives the component's api (`open`, `close`, `setValue`, ...) while mounted. */
  controller?: Controller<ColorPickerApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
}

/** The props a composed picker takes: the whole component's props, plus parts. */
export interface ComposedColorPickerProps extends ColorPickerProps {
  children?: JSX.Element;
}

/** The handle a part reads, with the primitive's generics filled in. */
type ColorPickerHandle_ = HeadlessHandle<
  PrimitiveColorPickerOptions,
  PrimitiveColorPickerState,
  PrimitiveColorPickerApi
>;

const HandleContext = createContext<ColorPickerHandle_>();
const ScopeContext = createContext<{ readonly presets: readonly string[] }>();

/** The names the wrappers own: everything else is an element prop. */
const OWNED = [
  "value",
  "defaultValue",
  "format",
  "disabled",
  "label",
  "presets",
  "parts",
  "onChange",
  "ref",
  "controller",
] as const;

/** The picker's imperative api: the primitive's, plus a colour by text and focus. */
export type ColorPickerApi = PrimitiveColorPickerApi & {
  /** Commits a colour written in any format `parseColor` reads; an unreadable one is ignored. */
  setValue(value: string): void;
  /** Moves focus into the picker: the trigger, or the first focusable part when composed. */
  focus(): void;
};

/** What `focus()` lands on, in document order inside the picker's root. */
const FOCUSABLE = '[data-part="trigger"], [tabindex="0"], input:not([disabled]), button:not([disabled])';

function buildColorPickerApi(
  api: PrimitiveColorPickerApi,
  root: () => HTMLElement | null,
): ColorPickerApi {
  return {
    ...api,
    setValue: (next: string) => {
      const parsed = parseColor(next);
      if (parsed !== undefined) {
        api.commit(rgbToHsv(hexToRgb(parsed)));
      }
    },
    focus: () => {
      root()?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    },
  };
}

/** A controller for a `ColorPicker`: its api, once the picker is mounted. */
export function createColorPickerController(): Controller<ColorPickerApi> {
  return createController<ColorPickerApi>();
}

/** Where the panel sits before the engine writes a transform. */
const BASE_STYLE = { position: "fixed", left: "0", top: "0" } as const;

/**
 * A colour picker, composed out of the parts the host places.
 *
 * Any children mean composition: Solid's children are getters that create the
 * part components, so a picker cannot inspect them without giving the parts
 * their context first — and a whole picker has no children to give.
 */
export function ColorPicker(props: ComposedColorPickerProps): JSX.Element {
  return (
    <Show
      when={props.parts === true || Object.prototype.hasOwnProperty.call(props, "children")}
      fallback={<ColorPickerWhole {...props} />}
    >
      <ColorPickerComposition {...props} />
    </Show>
  );
}

ColorPicker.displayName = "ColorPicker";

/** The whole component: the trigger row and the portalled panel. */
function ColorPickerWhole(props: ColorPickerProps): JSX.Element {
  const handle = usePrimitive(
    colorPickerPrimitive,
    () => ({
      ...(props.value === undefined ? {} : { value: props.value }),
      ...(props.defaultValue === undefined ? {} : { defaultValue: props.defaultValue }),
      ...(props.format === undefined ? {} : { format: props.format }),
      disabled: props.disabled === true,
      label: props.label ?? "",
      presets: props.presets ?? EMPTY_PRESETS,
      ...(props.onChange === undefined ? {} : { onChange: props.onChange }),
    }),
  );

  const api = handle.api;
  let rootElement: HTMLElement | null = null;
  useControllerAttach(props.controller, buildColorPickerApi(api, () => rootElement));
  const state = (): ColorPickerRootState => handle.state() as unknown as ColorPickerRootState;
  const open = (): boolean => state().open === true;
  const colors = (): readonly string[] => props.presets ?? [];

  // Every part is read unconditionally: they are the shape's elements, and the
  // panel's body is the only thing `Show` decides.
  const triggerSwatch = usePart(handle, "trigger-swatch");
  const triggerNode = usePart(handle, "trigger", () => ({
    children: triggerSwatch,
  }));
  const valueNode = usePart(handle, "value", () => ({
    // A JSX interpolation, so the text follows the colour instead of being
    // captured once (a plain string child is evaluated at creation).
    children: <>{formatColor(state().value, state().format)}</>,
  }));
  const row = usePart(handle, "row", () => ({ children: [triggerNode, valueNode] }));
  // The marks live inside their tracks; the
  // primitive names them as parts, the adapter nests them.
  const areaThumb = usePart(handle, "area-thumb");
  const area = usePart(handle, "area", () => ({ children: areaThumb }));
  const sliderThumb = usePart(handle, "slider-thumb");
  const slider = usePart(handle, "slider", () => ({ children: sliderThumb }));
  const input = usePart(handle, "input");
  const preview = usePart(handle, "preview");
  const panelContent = usePart(handle, "panel-content");
  const swatches = usePart(handle, "swatches", () => ({
    children: (
      <For each={colors()}>
        {(_preset, index) => (
          <ColorPickerPreset handle={handle} index={index()} />
        )}
      </For>
    ),
  }));
  const panelNode = usePart(
    handle,
    "panel",
    () => ({
      style: BASE_STYLE,
      children: [
        <Show when={open()}>{[area, slider, input, swatches, preview]}</Show>,
        panelContent,
      ],
    }),
    undefined,
    { portal: true },
  );

  return usePart<ColorPickerRootState>(
    handle,
    "root",
    () => ({
      ...hostProps(props as unknown as Record<string, unknown>, OWNED),
      style: props.style,
      ref: (node: HTMLElement | null) => {
        rootElement = node;
        props.ref?.(node === null ? null : { api, element: node });
      },
      children: [row, panelNode],
    }),
    props.render,
  );
}

/** One preset button, a component so a changed index reaches its part. */
function ColorPickerPreset(props: {
  readonly handle: ColorPickerHandle_;
  readonly index: number;
}): JSX.Element {
  return usePart(
    props.handle,
    "swatch-item",
    () => ({}),
    undefined,
    {
      get index() {
        return props.index;
      },
    },
  );
}

/**
 * The parts' root: an instance with no element of its own. The kit's group box
 * is the root part; the host's parts are what it holds.
 */
function ColorPickerComposition(props: ComposedColorPickerProps): JSX.Element {
  const values = createMemo<readonly string[]>(() =>
    props.presets !== undefined && props.presets.length > 0 ? props.presets : [],
  );
  const handle = usePrimitive(
    colorPickerPrimitive,
    () => ({
      ...(props.value === undefined ? {} : { value: props.value }),
      ...(props.defaultValue === undefined ? {} : { defaultValue: props.defaultValue }),
      ...(props.format === undefined ? {} : { format: props.format }),
      disabled: props.disabled === true,
      label: props.label ?? "",
      presets: values(),
      parts: true,
      ...(props.onChange === undefined ? {} : { onChange: props.onChange }),
    }),
  );

  let rootElement: HTMLElement | null = null;
  useControllerAttach(props.controller, buildColorPickerApi(handle.api, () => rootElement));

  // The host's parts are created under both providers; reading `props.children`
  // here would create them too early, so it stays inside the JSX below.
  const content = createMemo(() => (
    <HandleContext.Provider value={handle}>
      <ScopeContext.Provider value={{ presets: values() }}>
        {props.children}
      </ScopeContext.Provider>
    </HandleContext.Provider>
  ));

  return usePart(
    handle,
    "root",
    () => ({
      ...hostProps(props as unknown as Record<string, unknown>, OWNED),
      style: props.style,
      ref: (node: HTMLElement | null) => {
        rootElement = node;
      },
      children: content(),
    }),
    props.render,
  );
}

/** The handle a part reads, or a message that says how to give it one. */
function useColorPickerHandle(part: string): ColorPickerHandle_ {
  const handle = useContext(HandleContext);
  if (handle === undefined) {
    throw new Error(
      "<" +
        part +
        "> must be rendered inside <ColorPicker> (the composition root that creates the instance), or be given the part's handle by a component that read it there.",
    );
  }
  return handle;
}

/** The props one picker part accepts. */
export type ColorPickerPartProps = Record<string, unknown> & {
  children?: JSX.Element;
  render?: HeadlessPartRender<Record<string, unknown>>;
};

/** One part, with the host's `render` channel routed to the adapter. */
function useColorPickerPart(
  name: string,
  handle: ColorPickerHandle_,
  props: ColorPickerPartProps,
  options?: PartOptions,
): JSX.Element {
  return usePart(
    handle,
    name,
    () => {
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(props)) {
        if (key === "render" || key === "children") {
          continue;
        }
        const value = props[key];
        if (value !== undefined) {
          out[key] = value;
        }
      }
      if (props.children !== undefined) {
        out["children"] = props.children;
      }
      return out;
    },
    props.render,
    options,
  );
}

/**
 * The saturation/brightness surface: the element a press and the arrow keys act
 * on. Its own real box is what the pointer is measured against.
 */
export function ColorPickerArea(props: ColorPickerPartProps): JSX.Element {
  return useColorPickerPart("area", useColorPickerHandle("ColorPickerArea"), props);
}

/** The mark on the surface, showing which saturation and brightness are picked. */
export function ColorPickerAreaThumb(props: ColorPickerPartProps): JSX.Element {
  return useColorPickerPart("area-thumb", useColorPickerHandle("ColorPickerAreaThumb"), props);
}

/**
 * The canvas under the surface, for channels no gradient can draw.
 *
 * The kit paints its own area with CSS, so this element is optional and
 * transparent here; it exists because a host that paints a gamut needs the
 * element to paint into.
 */
export function ColorPickerAreaCanvas(props: ColorPickerPartProps): JSX.Element {
  return useColorPickerPart("area-canvas", useColorPickerHandle("ColorPickerAreaCanvas"), props);
}

/** The props a slider part takes. */
export interface ColorPickerSliderProps extends ColorPickerPartProps {
  /**
   * The channel this track drives.
   *
   * `hue` is the colour's rotation and `alpha` its opacity. Both are the same
   * part on the wire — the channel is what the element carries and what the
   * stylesheet paints differently — so a host places two of them and names
   * which is which.
   */
  readonly channel?: "hue" | "alpha";
}

/**
 * A track for one colour channel: the hue strip or the alpha ramp.
 */
export function ColorPickerSlider(props: ColorPickerSliderProps): JSX.Element {
  return useColorPickerPart(
    props.channel === "alpha" ? "alpha-slider" : "slider",
    useColorPickerHandle("ColorPickerSlider"),
    props,
  );
}

/** The mark on the hue track. */
export function ColorPickerSliderThumb(props: ColorPickerPartProps): JSX.Element {
  return useColorPickerPart(
    "slider-thumb",
    useColorPickerHandle("ColorPickerSliderThumb"),
    props,
  );
}

/** The mark on the alpha track. */
export function ColorPickerAlphaThumb(props: ColorPickerPartProps): JSX.Element {
  return useColorPickerPart(
    "alpha-slider-thumb",
    useColorPickerHandle("ColorPickerAlphaThumb"),
    props,
  );
}

/**
 * The eyedropper: a button that reads one pixel from the screen.
 *
 * The primitive renders it, and this part takes that element over so a host can
 * place it and give it its own icon. Where the browser has no `EyeDropper` the
 * button is disabled rather than missing.
 */
export function ColorPickerEyeDropper(props: ColorPickerPartProps): JSX.Element {
  return useColorPickerPart("eye-dropper", useColorPickerHandle("ColorPickerEyeDropper"), props);
}

/** The field that accepts a colour typed as hex, rgb() or hsl(). */
export function ColorPickerInput(props: ColorPickerPartProps): JSX.Element {
  return useColorPickerPart("input", useColorPickerHandle("ColorPickerInput"), props);
}

/** The colour itself, as a swatch a host can place. */
export function ColorPickerSwatch(props: ColorPickerPartProps): JSX.Element {
  return useColorPickerPart("swatch", useColorPickerHandle("ColorPickerSwatch"), props);
}

/** The list that holds the preset colours. */
export function ColorPickerSwatches(props: ColorPickerPartProps): JSX.Element {
  return useColorPickerPart("swatches", useColorPickerHandle("ColorPickerSwatches"), props);
}

/** The props a preset colour takes. */
export interface ColorPickerSwatchItemProps extends ColorPickerPartProps {
  /** The colour this item stands for; it is also the preset it selects. */
  readonly value?: string;
}

/**
 * One preset colour. The value names it, so the part is the kit's own button —
 * its selected state, its press and its keyboard handling included.
 *
 * Solid cannot scan the composed tree for item values before the instance
 * exists, so the preset list is the picker's `presets` prop; a value that is not
 * in it is a wiring mistake, reported with the list.
 */
export function ColorPickerSwatchItem(props: ColorPickerSwatchItemProps): JSX.Element {
  const scope = useContext(ScopeContext);
  const presets = scope?.presets ?? [];
  const index = props.value === undefined ? -1 : presets.indexOf(props.value);
  if (index === -1) {
    throw new Error(
      "<ColorPickerSwatchItem" +
        (props.value === undefined ? "" : ' value="' + props.value + '"') +
        "> needs the value of a preset this picker renders. The presets are: " +
        (presets.join(", ") || "none") +
        ". Pass the colour as value, and list it in the picker's presets prop.",
    );
  }
  return useColorPickerPart(
    "swatch-item",
    useColorPickerHandle("ColorPickerSwatchItem"),
    props,
    { index },
  );
}

/** The props one per-channel input takes. */
export interface ColorPickerChannelInputProps extends ColorPickerPartProps {
  /** The rgb channel this input edits. */
  readonly channel?: "red" | "green" | "blue";
}

/** The order the rgb channel inputs are rendered in, which names each part. */
const CHANNEL_INDEX: Readonly<Record<string, number>> = { red: 0, green: 1, blue: 2 };

/**
 * A number input for one rgb channel, in the units people read it in: 0 to 255.
 */
export function ColorPickerChannelInput(props: ColorPickerChannelInputProps): JSX.Element {
  const index = props.channel === undefined ? -1 : CHANNEL_INDEX[props.channel];
  if (index === undefined || index < 0) {
    throw new Error(
      '<ColorPickerChannelInput channel="' +
        String(props.channel) +
        '">: the channel must be "red", "green" or "blue", the three the rgb model has.',
    );
  }
  return useColorPickerPart(
    "channel-input",
    useColorPickerHandle("ColorPickerChannelInput"),
    props,
    { index },
  );
}
