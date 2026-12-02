// The Vue adapter for `ColorPicker`: the primitive owns the color math and the
// pad sessions (its drag probes injected from @bevelo/dom); the anchored panel
// owns positioning, dismissal and focus; Vue owns the elements.
//
// Two shapes:
//
// - Without `parts` the whole component: a trigger holding the swatch, its
//   formatted value beside it, and a portalled panel. The default slot is extra
//   panel content.
// - With `parts` the composition root: the kit's group box, providing the
//   instance to the `ColorPicker*` part components its default slot places. The
//   switch is a prop rather than inferred from the slot because the default
//   slot already means panel content in the whole form. A
//   `ColorPickerSwatchItem` names a colour from the picker's `presets`.
//
// @stable — follows semver.

import { defineComponent, h, Fragment, inject, provide } from "vue";
import type { InjectionKey, PropType, VNodeChild } from "vue";
import { colorPickerPrimitive, hexToRgb, parseColor, rgbToHsv } from "@bevelo/core";
import type {
  PrimitiveColorPickerApi,
  PrimitiveColorPickerOptions,
  PrimitiveColorPickerState,
} from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import type { HeadlessHandle } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(colorPickerPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
});

const BASE_STYLE = { position: "fixed", left: "0", top: "0" } as const;

/** The picker's imperative api: the primitive's, plus a colour by text and focus. */
export type ColorPickerApi = PrimitiveColorPickerApi & {
  /** Commits a colour written in any format `parseColor` reads; an unreadable one is ignored. */
  setValue(value: string): void;
  /** Moves focus into the picker: the trigger, or the first focusable part when composed. */
  focus(): void;
};

/** What `focus()` lands on, in document order inside the picker's root. */
const FOCUSABLE =
  '[data-part="trigger"], [tabindex="0"], input:not([disabled]), button:not([disabled])';

type ColorPickerHandle = HeadlessHandle<
  PrimitiveColorPickerOptions,
  PrimitiveColorPickerState,
  PrimitiveColorPickerApi
>;

interface ColorPickerScope {
  readonly handle: ColorPickerHandle;
  readonly presets: () => readonly string[];
}

const SCOPE: InjectionKey<ColorPickerScope> = Symbol("color-picker-composition");

export const ColorPicker = defineComponent({
  name: "ColorPicker",
  inheritAttrs: false,
  props: {
    ...schema.props,
    value: { type: String, required: false },
    defaultValue: { type: String, required: false },
    format: { type: String, required: false },
    disabled: { type: Boolean, default: false },
    label: { type: String, default: "" },
    presets: { type: Array, required: false },
    id: { type: String, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots, expose }) {
    const handle = usePrimitive(colorPickerPrimitive, schema.bind(props));
    const colorsOf = (): readonly string[] =>
      (props.presets as readonly string[] | undefined) ?? [];
    let rootElement: HTMLElement | null = null;
    const rootRef = (node: unknown): void => {
      rootElement = node instanceof HTMLElement ? node : null;
    };
    const api: ColorPickerApi = {
      ...handle.api,
      setValue: (next: string) => {
        const parsed = parseColor(next);
        if (parsed !== undefined) {
          handle.api.commit(rgbToHsv(hexToRgb(parsed)));
        }
      },
      focus: () => {
        rootElement?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
      },
    };
    expose({ api });
    provide(SCOPE, { handle: handle as unknown as ColorPickerHandle, presets: colorsOf });
    return () => {
      void handle.revision.value;
      if (props.parts === true) {
        return renderPart(handle, "root", { ...attrs, ref: rootRef }, slots.default?.());
      }
      const state = handle.state as unknown as { open?: boolean };
      const open = state.open === true;
      const colors = colorsOf();

      const triggerSwatch = renderPart(handle, "trigger-swatch", { key: "trigger-swatch" });
      const partState = (handle.part("value") as { state?: { text?: string } } | undefined)?.state;
      const valueNode = renderPart(handle, "value", { key: "value" }, partState?.text ?? "");
      const trigger = renderPart(handle, "trigger", {
        key: "trigger",
      }, [triggerSwatch]);
      const areaThumb = renderPart(handle, "area-thumb", { key: "area-thumb" });
      const area = renderPart(handle, "area", { key: "area" }, [areaThumb]);
      const sliderThumb = renderPart(handle, "slider-thumb", { key: "slider-thumb" });
      const slider = renderPart(handle, "slider", { key: "slider" }, [sliderThumb]);
      const input = renderPart(handle, "input", { key: "input" });
      const preview = renderPart(handle, "preview", { key: "preview" });
      const slotContent = slots.default?.();
      const panelContent = renderPart(handle, "panel-content", { key: "panel-content" }, slotContent);
      const swatchItems: VNodeChild[] = colors.map((preset, index) =>
        renderPart(handle, "swatch-item", { key: preset + ":" + String(index) }, undefined, { index }),
      );
      const swatches = renderPart(handle, "swatches", { key: "swatches" }, swatchItems);

      const body = open
        ? h("div", { key: "body" }, [area, slider, input, swatches, preview])
        : null;
      const panel = renderPart(handle, "panel", {
        key: "panel",
        style: { ...BASE_STYLE },
      }, [h(Fragment, null, [body, panelContent])], { portal: true });

      const row = renderPart(handle, "row", { key: "row" }, [
        h(Fragment, null, [trigger, valueNode]),
      ]);
      return renderPart(handle, "root", { ...attrs, ref: rootRef }, [
        h(Fragment, null, [row, panel]),
      ]);
    };
  },
});

/** Props for `ColorPicker`. */
export type ColorPickerProps = InstanceType<typeof ColorPicker>["$props"];

function useScope(component: string): ColorPickerScope {
  const scope = inject(SCOPE, undefined);
  if (scope === undefined) {
    throw new Error(
      "<" +
        component +
        "> must be rendered inside <ColorPicker parts> (the composition root that creates the instance).",
    );
  }
  return scope;
}

/** A part with no address: the element is the primitive's, attrs and slot are the host's. */
function plainPart(name: string, component: string) {
  return defineComponent({
    name: component,
    inheritAttrs: false,
    setup(_props, { attrs, slots }) {
      const scope = useScope(component);
      return () => {
        void scope.handle.revision.value;
        return renderPart(scope.handle, name, attrs, slots.default?.());
      };
    },
  });
}

/** The saturation/brightness surface: the element a press and the arrow keys act on. */
export const ColorPickerArea = plainPart("area", "ColorPickerArea");
/** The mark on the surface, showing which saturation and brightness are picked. */
export const ColorPickerAreaThumb = plainPart("area-thumb", "ColorPickerAreaThumb");
/** The canvas under the surface, for a host that paints a gamut. */
export const ColorPickerAreaCanvas = plainPart("area-canvas", "ColorPickerAreaCanvas");
/** The mark on the hue track. */
export const ColorPickerSliderThumb = plainPart("slider-thumb", "ColorPickerSliderThumb");
/** The mark on the alpha track. */
export const ColorPickerAlphaThumb = plainPart("alpha-slider-thumb", "ColorPickerAlphaThumb");
/** The eyedropper button; disabled where the browser has no `EyeDropper`. */
export const ColorPickerEyeDropper = plainPart("eye-dropper", "ColorPickerEyeDropper");
/** The field that accepts a colour typed as hex, rgb() or hsl(). */
export const ColorPickerInput = plainPart("input", "ColorPickerInput");
/** The colour itself, as a swatch a host can place. */
export const ColorPickerSwatch = plainPart("swatch", "ColorPickerSwatch");
/** The list that holds the preset colours. */
export const ColorPickerSwatches = plainPart("swatches", "ColorPickerSwatches");

/** A track for one colour channel: the hue strip (the default) or the alpha ramp. */
export const ColorPickerSlider = defineComponent({
  name: "ColorPickerSlider",
  inheritAttrs: false,
  props: {
    channel: { type: String as PropType<"hue" | "alpha">, required: false, default: undefined },
  },
  setup(props, { attrs, slots }) {
    const scope = useScope("ColorPickerSlider");
    return () => {
      void scope.handle.revision.value;
      return renderPart(
        scope.handle,
        props.channel === "alpha" ? "alpha-slider" : "slider",
        attrs,
        slots.default?.(),
      );
    };
  },
});

/** One preset colour: the kit's button for a colour listed in the picker's `presets`. */
export const ColorPickerSwatchItem = defineComponent({
  name: "ColorPickerSwatchItem",
  inheritAttrs: false,
  props: {
    value: { type: String, required: false, default: undefined },
  },
  setup(props, { attrs, slots }) {
    const scope = useScope("ColorPickerSwatchItem");
    return () => {
      void scope.handle.revision.value;
      const presets = scope.presets();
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
      return renderPart(scope.handle, "swatch-item", attrs, slots.default?.(), { index });
    };
  },
});

/** The order the rgb channel inputs are rendered in, which names each part. */
const CHANNEL_INDEX: Readonly<Record<string, number>> = { red: 0, green: 1, blue: 2 };

/** A number input for one rgb channel, in the units people read it in: 0 to 255. */
export const ColorPickerChannelInput = defineComponent({
  name: "ColorPickerChannelInput",
  inheritAttrs: false,
  props: {
    channel: { type: String as PropType<"red" | "green" | "blue">, required: true },
  },
  setup(props, { attrs, slots }) {
    const scope = useScope("ColorPickerChannelInput");
    return () => {
      void scope.handle.revision.value;
      const index = CHANNEL_INDEX[props.channel];
      if (index === undefined) {
        throw new Error(
          '<ColorPickerChannelInput channel="' +
            String(props.channel) +
            '">: the channel must be "red", "green" or "blue", the three the rgb model has.',
        );
      }
      return renderPart(scope.handle, "channel-input", attrs, slots.default?.(), { index });
    };
  },
});
