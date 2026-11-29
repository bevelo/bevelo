/**
 * @stable
 */
import {
  createContext,
  createElement,
  Fragment,
  isValidElement,
  useContext,
  useMemo,
  useRef,
} from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import type { ColorFormat } from "@ui-kit/core";
import { createAnchoredPanel } from "@ui-kit/core/bindings/anchored-panel";
import type { AnchoredPanel } from "@ui-kit/core/bindings/anchored-panel";
import { colorPickerPrimitive } from "@ui-kit/core/primitives/color-picker";
import type {
  PrimitiveColorPickerApi,
  PrimitiveColorPickerOptions,
  PrimitiveColorPickerState,
} from "@ui-kit/core/primitives/color-picker";
import { startPadSession } from "@ui-kit/dom";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, PartOptions } from "./headless";
import type { PartElementProps, PartHostProps, PrimitiveState, RenderProp } from "./primitive";
import { useIsomorphicLayoutEffect } from "./primitive";

// The colour picker on the headless path.
//
// `colorPickerPrimitive` owns the colour, the open value and every part's
// attributes and listeners — including the pad drags, through `api.pressSquare`
// / `pressHue` / `pressAlpha`, and the keyboard contract. This file owns the
// elements: the portal, the dismissals, the positioning against the trigger and
// the focus hand-in are here because the kernel is DOM-free (plan W1-11).
//
// Two shapes share the file, and one of them existed before:
//
// - Without children the whole component is the convenience form: a trigger
//   holding the swatch, its formatted value beside it, and a portalled panel
//   with the square, the hue track, the hex field, the presets and a preview.
// - With `ColorPicker*` parts among its children (or with `parts`) it is only
//   the composition root — an instance published to the parts below, rendering
//   the kit's group box and no trigger or panel at all — so the host decides
//   every element, exactly as the reference's examples write them.
//
// `onChange` is the canonical name and `onValueChange` is the kit's older alias:
// the kernel folds the alias, so a host writes either and gets one call per
// gesture.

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

/** Props for `ColorPicker`, including the alias prop. */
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
  /**
   * The composition switch. Internal: the composition root sets it, and a host
   * writing its own adapter may too. Left out, the shape is inferred from the
   * children.
   */
  parts?: boolean | undefined;
  /** Reports the colour a gesture produced, as a normalized hex string. */
  onChange?: ((value: string) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ((value: string) => void) | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<ColorPickerRootState>, ColorPickerRootState> | undefined;
  /** The root element (a composed picker owns no element, so it has none to give). */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives the component's api (`open`, `close`, `value`, ...) while mounted. */
  controller?: Controller<PrimitiveColorPickerApi> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/**
 * The props a composed picker takes: the whole component's props, plus the parts
 * the host places itself.
 *
 * Composition is the reference's shape, not the convenience form's: the parts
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
const ColorPickerScopeContext = createContext<{ readonly presets: readonly string[] }>({
  presets: [],
});

/** Whether a node tree holds one of this family's parts. */
function hasColorPickerParts(node: ReactNode): boolean {
  if (Array.isArray(node)) {
    return node.some((child) => hasColorPickerParts(child as ReactNode));
  }
  if (!isValidElement(node)) {
    return false;
  }
  if (COLOR_PICKER_PARTS.has(node.type)) {
    return true;
  }
  // A part counts wherever the host put it: a row or a wrapper around the
  // picture is still the host composing this component.
  return hasColorPickerParts((node.props as { children?: ReactNode }).children);
}

/**
 * The parts this family owns, compared by identity so another family's part (or
 * a clashing import) cannot switch this component into composition.
 */
const COLOR_PICKER_PARTS: ReadonlySet<unknown> = new Set<unknown>([
  ColorPickerArea,
  ColorPickerAreaThumb,
  ColorPickerAreaCanvas,
  ColorPickerAlphaThumb,
  ColorPickerChannelInput,
  ColorPickerEyeDropper,
  ColorPickerInput,
  ColorPickerSlider,
  ColorPickerSliderThumb,
  ColorPickerSwatch,
  ColorPickerSwatches,
  ColorPickerSwatchItem,
]);

/**
 * The props one picker part accepts.
 *
 * `className`, `style`, `children` and `render` are the host's channels; every
 * other prop (aria-*, data-*) is written on the element the part renders, over
 * the kit's own attributes and listeners.
 */
export type ColorPickerPartProps = PartHostProps<PrimitiveState>;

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
 * Without children this is the whole component, unchanged: a trigger holding the
 * swatch, its formatted value beside it, and a panel with the square, the hue
 * slider, the hex field and the presets. With children it is only the
 * composition root — an instance published to the parts below, rendering no
 * trigger and no panel — so the host decides every element.
 */
export function ColorPicker(props: ComposedColorPickerProps): ReactElement {
  if (props.parts !== true && !hasColorPickerParts(props.children)) {
    // No part among the children: the whole component, unchanged. A children
    // value that is not a part is not a composition request either.
    return createElement(ColorPickerWhole, props as ColorPickerProps);
  }
  return createElement(ColorPickerComposition, props);
}

ColorPicker.displayName = "ColorPicker";

/** A controller for a `ColorPicker`: its api, once the picker is mounted. */
export function createColorPickerController(): Controller<PrimitiveColorPickerApi> {
  return createController<PrimitiveColorPickerApi>();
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
    parts: _parts,
    children: _children,
    onChange,
    onValueChange,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  const handle = usePrimitive(colorPickerPrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(defaultValue === undefined ? {} : { defaultValue }),
    ...(format === undefined ? {} : { format }),
    disabled,
    label,
    ...(presets === undefined ? {} : { presets }),
    // Both names go in: the kernel folds the alias onto its canonical name and
    // calls it once, so the host's spelling reaches the same handler.
    ...(onChange === undefined ? {} : { onChange }),
    ...(onValueChange === undefined ? {} : { onValueChange }),
    startPadSession,
  });

  const api = handle.api;
  useControllerAttach(controller, api);
  const state = handle.state as unknown as ColorPickerRootState;
  const open = state.open === true;
  const colors = presets ?? [];
  const panelNode = useRef<HTMLElement | null>(null);
  const triggerNode = useRef<HTMLElement | null>(null);
  const anchoredPanel = useRef<AnchoredPanel | null>(null);
  anchoredPanel.current ??= createAnchoredPanel({
    isOpen: () => api.isOpen(),
    // A press on the trigger is the host's own toggle; closing here would make
    // the same click reopen the panel from its handler.
    dismiss: (reason, event) => {
      const trigger = triggerNode.current;
      if (reason === "outside-press" && trigger !== null && event.target instanceof Node && trigger.contains(event.target)) {
        return false;
      }
      api.close();
      return true;
    },
  });
  const panelBinding = anchoredPanel.current;

  useIsomorphicLayoutEffect(() => {
    panelBinding.sync(panelNode.current, {
      anchor: triggerNode.current ?? undefined,
      placement: "bottom-start",
      focusOnOpen: true,
    });
  });

  useIsomorphicLayoutEffect(() => {
    return () => {
      panelBinding.dispose();
    };
  }, [api, panelBinding]);

  // Every part is read unconditionally: the hooks inside usePart cannot be
  // called conditionally, and a part the shape excludes simply renders null.
  const triggerSwatch = usePart(handle as never, "trigger-swatch");
  const valueNode = usePart(handle as never, "value", {
    children: (partState: unknown) => (partState as { text: string }).text,
  });
  const trigger = usePart(handle as never, "trigger", {
    ref: (node: HTMLElement | null) => {
      triggerNode.current = node;
    },
    children: triggerSwatch,
  });
  // The marks live inside their tracks, as the reference renders them; the
  // primitive names them as parts, the adapter nests them.
  const areaThumb = usePart(handle as never, "area-thumb");
  const area = usePart(handle as never, "area", { children: areaThumb });
  const sliderThumb = usePart(handle as never, "slider-thumb");
  const slider = usePart(handle as never, "slider", { children: sliderThumb });
  const input = usePart(handle as never, "input");
  const preview = usePart(handle as never, "preview");
  const panelContent = usePart(handle as never, "panel-content");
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
      ref: (node: HTMLElement | null) => {
        panelNode.current = node;
      },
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
    onValueChange,
    value,
    defaultValue,
    format,
    disabled,
    label,
  } = props;
  // The instance treats a new array identity as a change, so the derived list
  // is memoised: building it inline would notify on every render and loop. An
  // explicit `presets` prop keeps its identity across this component's own
  // re-renders, which is what the kernel needs.
  const derived = useMemo(() => presetsFromParts(children), [children]);
  const values = useMemo(
    () => (presets !== undefined && presets.length > 0 ? presets : derived),
    [presets, derived],
  );
  const handle = usePrimitive(colorPickerPrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(defaultValue === undefined ? {} : { defaultValue }),
    ...(format === undefined ? {} : { format }),
    disabled: disabled === true,
    label: label ?? "",
    presets: values,
    parts: true,
    ...(onChange === undefined ? {} : { onChange }),
    ...(onValueChange === undefined ? {} : { onValueChange }),
    startPadSession,
  });

  const api = handle.api;
  useControllerAttach(controller, api);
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
  const root = usePart(typed as never, "root", {
    className,
    style,
    children: createElement(
      ColorPickerScopeContext.Provider,
      { value: { presets: values } },
      children,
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

/**
 * The saturation/brightness surface: the element a press and the arrow keys act
 * on. Its own real box is what the pointer is measured against.
 */
export function ColorPickerArea(props: ColorPickerPartProps): ReactNode {
  return useColorPickerPart("area", useColorPickerHandle("ColorPickerArea"), props);
}

/** The mark on the surface, showing which saturation and brightness are picked. */
export function ColorPickerAreaThumb(props: ColorPickerPartProps): ReactNode {
  return useColorPickerPart("area-thumb", useColorPickerHandle("ColorPickerAreaThumb"), props);
}

/**
 * The canvas under the surface, for channels no gradient can draw.
 *
 * The kit paints its own area with CSS, so this element is optional and
 * transparent here; it exists because the reference's examples place it and a
 * host that paints a gamut needs the element to paint into.
 */
export function ColorPickerAreaCanvas(props: ColorPickerPartProps): ReactNode {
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
  readonly channel?: "hue" | "alpha" | undefined;
}

/**
 * A track for one colour channel: the hue strip or the alpha ramp.
 *
 * They are distinguished at the call site rather than by two names because the
 * reference composes them identically and the channel is the only thing that
 * differs.
 */
export function ColorPickerSlider({ channel, ...props }: ColorPickerSliderProps): ReactNode {
  return useColorPickerPart(
    channel === "alpha" ? "alpha-slider" : "slider",
    useColorPickerHandle("ColorPickerSlider"),
    props,
  );
}

/** The mark on the hue track. */
export function ColorPickerSliderThumb(props: ColorPickerPartProps): ReactNode {
  return useColorPickerPart(
    "slider-thumb",
    useColorPickerHandle("ColorPickerSliderThumb"),
    props,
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
  const index = value === undefined ? -1 : scope.presets.indexOf(value);
  if (index === -1) {
    throw new Error(
      "<ColorPickerSwatchItem" +
        (value === undefined ? "" : ' value="' + value + '"') +
        "> needs the value of a preset this picker renders. The presets are: " +
        (scope.presets.join(", ") || "none") +
        ". Pass the colour as value, or pass the picker an explicit presets list.",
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
  readonly channel?: "red" | "green" | "blue" | undefined;
}

/** The order the rgb channel inputs are rendered in, which names each part. */
const CHANNEL_INDEX: Readonly<Record<string, number>> = { red: 0, green: 1, blue: 2 };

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
