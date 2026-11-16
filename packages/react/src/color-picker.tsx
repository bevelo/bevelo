/**
 * @stable
 */
import { createContext, createElement, isValidElement, useContext } from "react";
import type { ReactElement, ReactNode } from "react";
import { colorPicker } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";
import { presentIn, readIn, usePart, usePrimitive } from "./primitive";
import type { PartHostProps, PrimitiveHandle, PrimitiveState } from "./primitive";

/**
 * `onChange` is the canonical schema name; the kit's older `onValueChange` still works as an alias.
 *
 * The schema names the event once (@ui-kit/core's ./event-names) and core folds
 * the alias onto it, so the wrapper needs no event map: a host writes either
 * name and gets one call per gesture.
 */
const WholeColorPicker = createReactComponent(colorPicker);

/** Props for `ColorPicker`, including the alias prop. */
export type ColorPickerProps = PropsOfComponent<typeof WholeColorPicker>;

/**
 * The props a composed picker takes: the whole component's props, plus the parts
 * the host places itself.
 *
 * Composition is the reference's shape, not the convenience form's: the parts
 * `<ColorPickerArea>`, `<ColorPickerSlider>` and `<ColorPickerInput>` are the
 * picker's whole body, so a composed picker has no trigger and no popover at
 * all - it is a group of parts laid out where the host writes them. The whole
 * component (no parts) keeps its trigger and its portalled panel, which is what
 * an application that only wants "a button that opens a picker" uses.
 */
export interface ComposedColorPickerProps extends ColorPickerProps {
  children?: ReactNode;
}

/** The name of the context a picker's parts read their handle from. */
const COLOR_PICKER = "color-picker";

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
  ColorPickerChannelInput,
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

/** The presets the composed picker's items name, shared with the item parts. */
interface ColorPickerScope {
  readonly presets: readonly string[];
}

const ColorPickerScopeContext = createContext<ColorPickerScope>({ presets: [] });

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
    // fragment, a label beside the field. The scan is over the tree the host
    // wrote, so a layout element between the picker and its items does not hide
    // them from the component's model.
    visit((child.props as { children?: ReactNode }).children);
  };
  visit(node);
  return presets;
}

/**
 * A colour picker, composed out of the parts the host places.
 *
 * Without children this is the generated whole component, unchanged: a trigger
 * holding the swatch, its formatted value beside it, and a panel with the
 * square, the hue slider, the hex field and the presets. With children it is
 * only the composition root - an instance published to the parts below, which
 * renders no element of its own - so the host decides every element, exactly as
 * the reference's examples write them.
 */
export function ColorPicker(props: ComposedColorPickerProps): ReactElement {
  if (!hasColorPickerParts(props.children)) {
    // No part among the children: the whole component, unchanged. A children
    // value that is not a part is not a composition request either.
    return createElement(WholeColorPicker, props as ColorPickerProps);
  }
  return createElement(ColorPickerComposition, props);
}

ColorPicker.displayName = "ColorPicker";

/**
 * The parts' root: an instance with no element of its own.
 *
 * `render` is accepted for prop compatibility with the whole component but has
 * nothing to replace here - the host owns every element through the parts - so
 * it is dropped rather than silently changing what the parts render.
 */
function ColorPickerComposition(props: ComposedColorPickerProps): ReactElement {
  const { children, render: _render, presets, ...options } = props;
  const values = presets !== undefined && presets.length > 0 ? presets : presetsFromParts(children);
  const handle = usePrimitive(colorPicker, { ...options, presets: values, parts: true } as never);
  const Provider = presentIn(handle, COLOR_PICKER);
  // The root is a part of its own: the picker's group box stays the component's
  // (its data-color, its disabled flag and its name for CSS), and the host's
  // parts are what it holds. The instance's own element is never inserted.
  const root = usePart("root", handle, {
    children: createElement(
      ColorPickerScopeContext.Provider,
      { value: { presets: values } },
      children,
    ),
  });
  return createElement(Provider, null, root);
}

/** The handle a part reads, or a message that says how to give it one. */
function useColorPickerHandle(part: string): PrimitiveHandle {
  const handle = readIn<PrimitiveHandle>(COLOR_PICKER, { optional: true, part });
  if (handle === null) {
    throw new Error(
      "<" +
        part +
        "> must be rendered inside <ColorPicker> (the composition root that creates the instance), or be given the part's handle by a component that read it there.",
    );
  }
  return handle;
}

/**
 * The saturation/brightness surface: the element a press and the arrow keys act
 * on. Its own real box is what the pointer is measured against.
 */
export function ColorPickerArea(props: ColorPickerPartProps): ReactNode {
  return usePart("area", useColorPickerHandle("ColorPickerArea"), props);
}

/** The mark on the surface, showing which saturation and brightness are picked. */
export function ColorPickerAreaThumb(props: ColorPickerPartProps): ReactNode {
  return usePart("area-thumb", useColorPickerHandle("ColorPickerAreaThumb"), props);
}

/**
 * The canvas under the surface, for channels no gradient can draw.
 *
 * The kit paints its own area with CSS, so this element is optional and
 * transparent here; it exists because the reference's examples place it and a
 * host that paints a gamut needs the element to paint into.
 */
export function ColorPickerAreaCanvas(props: ColorPickerPartProps): ReactNode {
  return usePart("area-canvas", useColorPickerHandle("ColorPickerAreaCanvas"), props);
}

/** The props a slider part takes. */
export interface ColorPickerSliderProps extends ColorPickerPartProps {
  /** The channel this track drives. Only `hue` exists: the kit's colour model
   * is HSV with an alpha it never edits, so there is no second track. */
  readonly channel?: "hue" | undefined;
}

/**
 * A track for one colour channel: the hue strip.
 *
 * The reference also has an alpha track. The kit has no alpha surface, so the
 * channel is checked rather than silently ignored: a `channel="alpha"` port
 * fails at the call site with a message that says what exists.
 */
export function ColorPickerSlider({ channel, ...props }: ColorPickerSliderProps): ReactNode {
  if (channel !== undefined && channel !== "hue") {
    throw new Error(
      '<ColorPickerSlider channel="' +
        channel +
        '">: only "hue" exists. The kit has a hue track and no alpha track, so an alpha slider has no element to take over.',
    );
  }
  return usePart("slider", useColorPickerHandle("ColorPickerSlider"), props);
}

/** The mark on the hue track. */
export function ColorPickerSliderThumb(props: ColorPickerPartProps): ReactNode {
  return usePart("slider-thumb", useColorPickerHandle("ColorPickerSliderThumb"), props);
}

/** The field that accepts a colour typed as hex, rgb() or hsl(). */
export function ColorPickerInput(props: ColorPickerPartProps): ReactNode {
  return usePart("input", useColorPickerHandle("ColorPickerInput"), props);
}

/** The colour itself, as a swatch a host can place. */
export function ColorPickerSwatch(props: ColorPickerPartProps): ReactNode {
  return usePart("swatch", useColorPickerHandle("ColorPickerSwatch"), props);
}

/** The list that holds the preset colours. */
export function ColorPickerSwatches(props: ColorPickerPartProps): ReactNode {
  return usePart("swatches", useColorPickerHandle("ColorPickerSwatches"), props);
}

/** The props a preset colour takes. */
export interface ColorPickerSwatchItemProps extends ColorPickerPartProps {
  /** The colour this item stands for; it is also the preset it selects. */
  readonly value?: string | undefined;
}

/**
 * One preset colour. The value names it, so the part is the kit's own button -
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
  return usePart("swatch-item", useColorPickerHandle("ColorPickerSwatchItem"), props, undefined, {
    index,
  });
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
  return usePart("channel-input", useColorPickerHandle("ColorPickerChannelInput"), props, undefined, {
    index,
  });
}
