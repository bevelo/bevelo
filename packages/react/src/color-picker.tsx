/**
 * @stable
 */
import { createContext, createElement, Fragment, isValidElement, useContext, useMemo } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import type { ColorFormat } from "@bevelo/core";
import { colorPickerPrimitive } from "@bevelo/core/primitives/color-picker";
import type {
  ColorPickerChannel,
  ColorPickerSpace,
  PrimitiveColorPickerApi,
  PrimitiveColorPickerChangeDetails,
  PrimitiveColorPickerOptions,
  PrimitiveColorPickerState,
} from "@bevelo/core/primitives/color-picker";
import { definedProps } from "./compound-helpers";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, PartOptions } from "./headless";
import type { PartElementProps, PartHostProps, PrimitiveState, RenderProp } from "./primitive";
import { mergeRefs, useIsomorphicLayoutEffect } from "./primitive";
import { useCollection, useCollectionItem } from "./compound-registry";
import type { CollectionEntry, RegisterEntry } from "./compound-registry";

// The colour picker on the headless path.
//
// `colorPickerPrimitive` owns the colour, the open value and every part's
// attributes and listeners — including the pad drags, through `api.pressSquare`
// / `pressHue` / `pressAlpha`, and the keyboard contract. This file owns the
// elements: the portal, the dismissals, the positioning against the trigger and
// the focus hand-in are here because the kernel is DOM-free.
//
// Two shapes share the file:
//
// - Without children the whole component is the convenience form: a trigger
//   holding the swatch, its formatted value beside it, and a portalled panel
//   with the square, the hue track, the hex field, the presets and a preview.
// - With `ColorPicker*` parts among its children (or with `parts`) it is only
//   the composition root — an instance published to the parts below, rendering
//   the kit's group box and no trigger or panel at all — so the host decides
//   every element.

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

/** What a change or a commit reports after the colour. */
export type ColorPickerChangeDetails = PrimitiveColorPickerChangeDetails;

export type ColorPickerApi = PrimitiveColorPickerApi & {
  setValue(value: string): void;
  focus(): void;
};

/** A colour space the area and the sliders can edit. */
export type ColorPickerSpaceName = ColorPickerSpace;

/** The gamut a value is held to: sRGB (a hex), Display P3, or none (`false`). */
export type ColorPickerGamutName = "srgb" | "p3" | false;

/** A channel a slider or an area can edit: any channel of the space, or the alpha. */
export type ColorPickerChannelName = ColorPickerChannel["key"] | "alpha";

/** The direction a slider runs. */
export type ColorPickerOrientation = "horizontal" | "vertical";

/** Props for `ColorPicker`. */
export type ColorPickerProps = {
  /** Controlled hex colour. Left out, the picker keeps its own copy. */
  value?: string | undefined;
  /** Starting colour when the host does not control it. */
  defaultValue?: string | undefined;
  /** How the trigger and the field write the colour out. */
  format?: ColorFormat | undefined;
  disabled?: boolean | undefined;
  /** Accessible name for the trigger, and the stem of the panel's name. */
  label?: string | undefined;
  /** Swatches offered at the bottom of the panel, and in the composed form. */
  presets?: readonly string[] | undefined;
  /** Form field name; with one, a hidden input carries the colour. */
  name?: string | undefined;
  /** The colour space the area and the sliders edit: hsv (the default), hsl or oklch. */
  space?: ColorPickerSpaceName | undefined;
  /**
   * The gamut the value is held to. `srgb` (the default) keeps a hex; `p3` and `false`
   * keep `oklch()` text, because a hex cannot hold those colours.
   */
  gamut?: ColorPickerGamutName | undefined;
  /** Keeps the parts focusable and the value submitted; drags, keys, text and presets change nothing. */
  readOnly?: boolean | undefined;
  /**
   * The composition switch. Internal: the composition root sets it, and a host
   * writing its own adapter may too. Left out, the shape is inferred from the
   * children.
   */
  parts?: boolean | undefined;
  /** Reports the colour a gesture produced, as a normalized hex string. */
  onChange?: ((value: string, details: ColorPickerChangeDetails) => void) | undefined;
  /** Reports the colour once the gesture that changed it has ended. */
  onCommit?: ((value: string, details: ColorPickerChangeDetails) => void) | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<ColorPickerRootState>, ColorPickerRootState> | undefined;
  /** The root element (a composed picker owns no element, so it has none to give). */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives the component's api (`open`, `close`, `value`, ...) while mounted. */
  controller?: Controller<ColorPickerApi> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/**
 * The props a composed picker takes: the whole component's props, plus the parts
 * the host places itself.
 *
 * Composition is not the convenience form's shape: the parts
 * `<ColorPickerArea>`, `<ColorPickerSlider>` and `<ColorPickerInput>` are the
 * picker's whole body, so a composed picker has no trigger and no popover at
 * all — it is a group of parts laid out where the host writes them.
 */
export interface ComposedColorPickerProps extends ColorPickerProps {
  children?: ReactNode;
}

/** The handle a part reads, with the primitive's generics filled in. */
type ColorPickerHandle_ = HeadlessHandle<
  PrimitiveColorPickerOptions,
  PrimitiveColorPickerState,
  PrimitiveColorPickerApi
>;

const ColorPickerHandleContext = createContext<ColorPickerHandle_ | null>(null);

/** The presets a composed tree names, read off the swatch-item parts. */
const ColorPickerScopeContext = createContext<{
  readonly presets: readonly string[];
  /** Absent when the host passes `presets`: the items then name presets, they do not make them. */
  readonly register?: RegisterEntry<CollectionEntry> | undefined;
}>({
  presets: [],
});

/**
 * The props one picker part accepts.
 *
 * `className`, `style`, `children` and `render` are the host's channels; every
 * other prop (aria-*, data-*) is written on the element the part renders, over
 * the kit's own attributes and listeners.
 */
export type ColorPickerPartProps = PartHostProps<PrimitiveState>;

/** The contextual scope an area's thumb and canvas read: "x/y", or undefined for the space's pair. */
const AreaScopeContext = createContext<string | undefined>(undefined);

/** The contextual scope a slider's thumb reads: "channel/orientation". */
const SliderScopeContext = createContext<string | undefined>(undefined);

/** A part's address for a scope, or none when the part has no scope to name. */
function scopeOptions(scope: string | undefined): { scope: string } | undefined {
  return scope === undefined ? undefined : { scope };
}

/**
 * The presets a composed tree names, read off the swatch-item parts.
 *
 * The items are the model, the way a tab part names its tab: each one carries
 * the colour it stands for, and the component builds one button per preset. A
 * host that passes `presets` explicitly keeps them, which is how a picker with
 * a fixed palette and no item parts still works.
 */
function presetsFromParts(node: ReactNode): string[] {
  const presets: string[] = [];
  const visit = (child: ReactNode): void => {
    if (Array.isArray(child)) {
      for (const entry of child) {
        visit(entry as ReactNode);
      }
      return;
    }
    if (!isValidElement(child)) {
      return;
    }
    if (child.type === ColorPickerSwatchItem) {
      const value = (child.props as { value?: unknown }).value;
      if (typeof value === "string" && !presets.includes(value)) {
        presets.push(value);
      }
      return;
    }
    // Anything else is transparent: the list, a row the host wrapped it in, a
    // fragment, a label beside the field.
    visit((child.props as { children?: ReactNode }).children);
  };
  visit(node);
  return presets;
}

/**
 * A colour picker, composed out of the parts the host places.
 *
 * Without children this is the whole component: a trigger holding the
 * swatch, its formatted value beside it, and a panel with the square, the hue
 * slider, the hex field and the presets. With children it is only the
 * composition root — an instance published to the parts below, rendering no
 * trigger and no panel — so the host decides every element.
 */
export function ColorPicker(props: ComposedColorPickerProps): ReactElement {
  const { children } = props;
  if (props.parts !== true && (children === undefined || children === null || children === false)) {
    return createElement(ColorPickerWhole, props as ColorPickerProps);
  }
  return createElement(ColorPickerComposition, props);
}

ColorPicker.displayName = "ColorPicker";

/** A controller for a `ColorPicker`: its api, once the picker is mounted. */
function buildColorPickerApi(api: PrimitiveColorPickerApi): ColorPickerApi {
  return {
    ...api,
    setValue: (next: string) => {
      api.setValue(next);
    },
    focus: () => {},
  };
}

export function createColorPickerController(): Controller<ColorPickerApi> {
  return createController<ColorPickerApi>();
}

/** Where the panel sits before the engine writes a transform. */
const BASE_STYLE: CSSProperties = { position: "fixed", left: "0", top: "0" };

/** The whole component: the trigger row and the portalled panel. */
function ColorPickerWhole(props: ColorPickerProps & { children?: ReactNode }): ReactElement {
  const {
    value,
    defaultValue,
    format,
    disabled = false,
    label = "",
    presets,
    name,
    space,
    gamut,
    readOnly,
    parts: _parts,
    children: _children,
    onChange,
    onCommit,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  const handle = usePrimitive(colorPickerPrimitive, definedProps({
    value,
    defaultValue,
    format,
    disabled,
    label,
    presets,
    name,
    space,
    gamut,
    readOnly,
    onChange,
    onCommit,
  }));

  const api = handle.api;
  const controllerApi = useMemo(() => buildColorPickerApi(api), [api]);
  useControllerAttach(controller, controllerApi);
  const state = handle.state as unknown as ColorPickerRootState;
  const open = state.open === true;
  const colors = presets ?? [];
  // Every part is read unconditionally: the hooks inside usePart cannot be
  // called conditionally, and a part the shape excludes simply renders null.
  const triggerSwatch = usePart(handle as never, "trigger-swatch");
  const valueNode = usePart(handle as never, "value", {
    children: (partState: unknown) => (partState as { text: string }).text,
  });
  const trigger = usePart(handle as never, "trigger", {
    children: triggerSwatch,
  });
  // The marks live inside their tracks; the
  // primitive names them as parts, the adapter nests them.
  const areaThumb = usePart(handle as never, "area-thumb");
  const area = usePart(handle as never, "area", { children: areaThumb });
  const sliderThumb = usePart(handle as never, "slider-thumb");
  const slider = usePart(handle as never, "slider", { children: sliderThumb });
  const input = usePart(handle as never, "input");
  const preview = usePart(handle as never, "preview");
  const panelContent = usePart(handle as never, "panel-content");
  const formValue = usePart(handle as never, "form-value");
  const swatches = usePart(handle as never, "swatches", {
    children: colors.map((preset, index) =>
      createElement(ColorPickerPreset, {
        key: preset + ":" + String(index),
        handle: handle as never,
        index,
      }),
    ),
  });
  const panel = usePart(
    handle as never,
    "panel",
    {
      style: BASE_STYLE,
      children: createElement(
        Fragment,
        null,
        open
          ? createElement(
              "div",
              { key: "body" },
              area,
              slider,
              input,
              swatches,
              preview,
            )
          : null,
        panelContent,
      ),
    },
    undefined,
    { portal: true },
  );

  const root = usePart<ColorPickerRootState>(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: createElement(
        Fragment,
        null,
        usePart(
          handle as never,
          "row",
          { children: createElement(Fragment, null, trigger, valueNode) },
        ),
        panel,
        formValue,
      ),
    },
    render as never,
  );

  return root as ReactElement;
}

/** One preset button, a component so its `usePart` hook is not in a loop. */
function ColorPickerPreset(props: {
  readonly handle: HeadlessHandle<Record<string, unknown>, unknown, unknown>;
  readonly index: number;
}): ReactNode {
  return usePart(props.handle as never, "swatch-item", {}, undefined, {
    index: props.index,
  });
}

/**
 * The parts' root: an instance with no element of its own.
 *
 * `render` is accepted for prop compatibility with the whole component but has
 * nothing to replace here — the host owns every element through the parts — so
 * it is dropped rather than silently changing what the parts render.
 */
function ColorPickerComposition(props: ComposedColorPickerProps): ReactElement {
  const {
    children,
    render: _render,
    presets,
    parts: _parts,
    className,
    style,
    ref: _ref,
    controller,
    onChange,
    onCommit,
    name,
    value,
    defaultValue,
    format,
    disabled,
    label,
    space,
    gamut,
    readOnly,
    ...element
  } = props;
  // The instance treats a new array identity as a change, so the derived list
  // is memoised: building it inline would notify on every render and loop. An
  // explicit `presets` prop keeps its identity across this component's own
  // re-renders, which is what the kernel needs.
  const walked = useMemo(() => presetsFromParts(children).map((preset) => ({ value: preset })), [children]);
  // Swatch items inside host components register once mounted.
  const collection = useCollection(walked);
  const hostPresets = presets !== undefined && presets.length > 0 ? presets : undefined;
  const registered = collection.items;
  const derived = useMemo(() => [...new Set(registered.map((entry) => entry.value))], [registered]);
  const values = hostPresets ?? derived;
  const handle = usePrimitive(colorPickerPrimitive, definedProps({
    value,
    defaultValue,
    format,
    disabled: disabled === true,
    label: label ?? "",
    presets: values,
    parts: true,
    name,
    space,
    gamut,
    readOnly,
    onCommit,
    onChange,
  }));

  const api = handle.api;
  const controllerApi = useMemo(() => buildColorPickerApi(api), [api]);
  useControllerAttach(controller, controllerApi);
  const typed = handle as unknown as ColorPickerHandle_;

  useIsomorphicLayoutEffect(() => {
    return () => {
    };
  }, [api]);

  // A composed picker owns no element of its own to hand a ref: the host's
  // parts are the markup. The api is attached to the controller instead.

  // The root is a part of its own: the picker's group box stays the component's
  // (its data-color, its disabled flag and its name for CSS), and the host's
  // parts are what it holds. The instance's own element is never inserted.
  // A named picker carries its colour in a hidden input of its own: the host's
  // parts are the visible markup, so there is nowhere else for it to go.
  const formValue = usePart(typed as never, "form-value");
  const root = usePart(typed as never, "root", {
    ...element,
    className,
    style,
    children: createElement(
      ColorPickerScopeContext.Provider,
      { value: { presets: values, register: hostPresets === undefined ? collection.register : undefined } },
      children,
      formValue,
    ),
  });
  return createElement(
    ColorPickerHandleContext.Provider,
    { value: typed },
    root,
  ) as ReactElement;
}

/** The handle a part reads, or a message that says how to give it one. */
function useColorPickerHandle(part: string): ColorPickerHandle_ {
  const handle = useContext(ColorPickerHandleContext);
  if (handle === null) {
    throw new Error(
      "<" +
        part +
        "> must be rendered inside <ColorPicker> (the composition root that creates the instance), or be given the part's handle by a component that read it there.",
    );
  }
  return handle;
}

/** One part, with the host's `render` channel routed to the adapter. */
function useColorPickerPart(
  name: string,
  handle: ColorPickerHandle_,
  props: ColorPickerPartProps,
  options?: PartOptions,
): ReactNode {
  const { render, children, ...rest } = props as Record<string, unknown>;
  return usePart(
    handle as never,
    name,
    children === undefined ? rest : { ...rest, children },
    render as never,
    options,
  );
}

/** The props an area takes: the part's own, and the two channels it edits. */
export interface ColorPickerAreaProps extends ColorPickerPartProps {
  /** The channel across the area, left to right. Left out, the space's first channel of its pair. */
  readonly x?: ColorPickerChannelName | undefined;
  /** The channel up the area, bottom to top. Left out, the space's second channel of its pair. */
  readonly y?: ColorPickerChannelName | undefined;
}

/**
 * The area: the element a press and the arrow keys act on, which edits two channels
 * of the space. Its own real box is what the pointer is measured against.
 *
 * The default pair is saturation and brightness in HSV, saturation and lightness in
 * HSL, and chroma and lightness in OKLCH. `x` and `y` name another pair.
 */
export function ColorPickerArea(props: ColorPickerAreaProps): ReactNode {
  const { x, y, children, ...rest } = props;
  const scope = x === undefined && y === undefined ? undefined : `${x ?? ""}/${y ?? ""}`;
  return useColorPickerPart(
    "area",
    useColorPickerHandle("ColorPickerArea"),
    {
      ...rest,
      children: createElement(AreaScopeContext.Provider, { value: scope }, children as ReactNode),
    },
    scopeOptions(scope),
  );
}

/** The mark on the surface, showing which saturation and brightness are picked. */
export function ColorPickerAreaThumb(props: ColorPickerPartProps): ReactNode {
  const scope = useContext(AreaScopeContext);
  return useColorPickerPart(
    "area-thumb",
    useColorPickerHandle("ColorPickerAreaThumb"),
    props,
    scopeOptions(scope),
  );
}

/**
 * The canvas under the surface, for channels no gradient can draw.
 *
 * The kit paints its own area with CSS, so this element is optional and
 * transparent here; it exists because a host that paints a gamut needs the
 * element to paint into.
 */
export function ColorPickerAreaCanvas(props: ColorPickerPartProps): ReactNode {
  const scope = useContext(AreaScopeContext);
  return useColorPickerPart(
    "area-canvas",
    useColorPickerHandle("ColorPickerAreaCanvas"),
    props,
    scopeOptions(scope),
  );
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
  readonly channel?: ColorPickerChannelName | undefined;
  /** The direction the track runs. Left out, the track runs left to right. */
  readonly orientation?: ColorPickerOrientation | undefined;
}

/**
 * A track for one colour channel of the space, or for the alpha.
 *
 * The hue track and the alpha ramp are the two common cases; any other channel
 * of the space (saturation, lightness, chroma, ...) works the same way. A channel the
 * space does not have throws when the track renders.
 */
export function ColorPickerSlider({
  channel,
  orientation,
  children,
  ...props
}: ColorPickerSliderProps): ReactNode {
  const name = channel ?? "hue";
  const direction = orientation ?? "horizontal";
  const scope = `${name}/${direction}`;
  return useColorPickerPart(
    name === "alpha" ? "alpha-slider" : "slider",
    useColorPickerHandle("ColorPickerSlider"),
    {
      ...props,
      children: createElement(SliderScopeContext.Provider, { value: scope }, children as ReactNode),
    },
    { scope },
  );
}

/** The mark on the track it sits in: the hue track's, or the alpha track's when it sits in that one. */
export function ColorPickerSliderThumb(props: ColorPickerPartProps): ReactNode {
  const scope = useContext(SliderScopeContext);
  return useColorPickerPart(
    "slider-thumb",
    useColorPickerHandle("ColorPickerSliderThumb"),
    props,
    scopeOptions(scope),
  );
}

/** The mark on the alpha track. */
export function ColorPickerAlphaThumb(props: ColorPickerPartProps): ReactNode {
  return useColorPickerPart(
    "alpha-slider-thumb",
    useColorPickerHandle("ColorPickerAlphaThumb"),
    props,
  );
}

/**
 * The eyedropper: a button that reads one pixel from the screen.
 *
 * The primitive renders it (the platform `EyeDropper` API is the component's own
 * behaviour, not a host's), and this part takes that element over so a host can
 * place it and give it its own icon. Where the browser has no `EyeDropper` the
 * button is disabled rather than missing.
 */
export function ColorPickerEyeDropper(props: ColorPickerPartProps): ReactNode {
  return useColorPickerPart("eye-dropper", useColorPickerHandle("ColorPickerEyeDropper"), props);
}

/** The field that accepts a colour typed as hex, rgb() or hsl(). */
export function ColorPickerInput(props: ColorPickerPartProps): ReactNode {
  return useColorPickerPart("input", useColorPickerHandle("ColorPickerInput"), props);
}

/** The colour itself, as a swatch a host can place. */
export function ColorPickerSwatch(props: ColorPickerPartProps): ReactNode {
  return useColorPickerPart("swatch", useColorPickerHandle("ColorPickerSwatch"), props);
}

/** The list that holds the preset colours. */
export function ColorPickerSwatches(props: ColorPickerPartProps): ReactNode {
  return useColorPickerPart("swatches", useColorPickerHandle("ColorPickerSwatches"), props);
}

/** The props a preset colour takes. */
export interface ColorPickerSwatchItemProps extends ColorPickerPartProps {
  /** The colour this item stands for; it is also the preset it selects. */
  readonly value?: string | undefined;
}

/**
 * One preset colour. The value names it, so the part is the kit's own button —
 * its selected state, its press and its keyboard handling included.
 */
export function ColorPickerSwatchItem({ value, ...props }: ColorPickerSwatchItemProps): ReactNode {
  const scope = useContext(ColorPickerScopeContext);
  const itemRef = useCollectionItem(value === undefined ? undefined : scope.register, { value: value ?? "" });
  const index = value === undefined ? -1 : scope.presets.indexOf(value);
  // An item inside a host component names no preset until its registration lands.
  if (index === -1 && value !== undefined && scope.register !== undefined) {
    return createElement("span", { ref: itemRef, hidden: true });
  }
  if (index === -1) {
    throw new Error(
      "<ColorPickerSwatchItem" +
        (value === undefined ? "" : ' value="' + value + '"') +
        "> needs the value of a preset this picker renders. The presets are: " +
        (scope.presets.join(", ") || "none") +
        ". Pass the colour as value, or pass the picker an explicit presets list.",
    );
  }
  return createElement(SwatchItemPart, { host: { ...props, ref: props.ref === undefined ? itemRef : mergeRefs<HTMLElement>(itemRef, props.ref as Ref<HTMLElement>) }, index });
}

/** A swatch item's part as its own component, so an item with no preset yet calls no part hooks. */
function SwatchItemPart(props: { readonly host: ColorPickerPartProps; readonly index: number }): ReactNode {
  return useColorPickerPart(
    "swatch-item",
    useColorPickerHandle("ColorPickerSwatchItem"),
    props.host,
    { index: props.index },
  );
}

/** The props one per-channel input takes. */
export interface ColorPickerChannelInputProps extends ColorPickerPartProps {
  /** The channel this input edits. */
  readonly channel?: "red" | "green" | "blue" | "alpha" | undefined;
}

/** The order the rgb channel inputs are rendered in, which names each part. */
const CHANNEL_INDEX: Readonly<Record<string, number>> = { red: 0, green: 1, blue: 2, alpha: 3 };

/**
 * A number input for one rgb channel, in the units people read it in: 0 to 255.
 */
export function ColorPickerChannelInput({
  channel,
  ...props
}: ColorPickerChannelInputProps): ReactNode {
  const index = channel === undefined ? -1 : CHANNEL_INDEX[channel];
  if (index === undefined || index < 0) {
    throw new Error(
      '<ColorPickerChannelInput channel="' +
        String(channel) +
        '">: the channel must be "red", "green", "blue" or "alpha".',
    );
  }
  return useColorPickerPart(
    "channel-input",
    useColorPickerHandle("ColorPickerChannelInput"),
    props,
    { index },
  );
}
