// <bevelo-color-picker> — strict custom element with two shapes.
//
// - Whole (the default): a swatch trigger and the value text in the host, and a
//   panel portalled to the layer root with the saturation area, hue slider,
//   text input, presets and preview. Light-DOM children render at the end of
//   the panel.
// - Composed (`parts`): the kit's group box, laid out from the light-DOM
//   children. An element carrying `data-color-picker-part` becomes that part
//   (its own attributes and children kept), every other element and text node
//   is kept as written, so the host places the area, the tracks, the alpha
//   ramp, the channel inputs, the eyedropper and the swatches itself.
//
// Form-associated: the color is submitted in its `format` under the host's
// `name`. The `api` property adds `setValue` and `focus` to the primitive's.
//
// @stable — follows semver.

import { colorPickerPrimitive } from "@bevelo/core/primitives/color-picker";
import type { PrimitiveColorPickerApi } from "@bevelo/core/primitives/color-picker";
import { hexToRgb, parseColor, rgbToHsv } from "@bevelo/core/foundation/color";
import type { Child } from "@bevelo/core";
import { defineStrictElement, portalled } from "../strict/element";
import type { StrictElementContext } from "../strict/element";
import { formField } from "../strict/form-value";

const PANEL_STYLE = "position: fixed; left: 0; top: 0;";

/** The attribute that turns a light-DOM element into a picker part. */
const PART_ATTRIBUTE = "data-color-picker-part";

/**
 * The part names a host writes, mapped to the primitive's slots. They follow
 * the other adapters' component names: `slider` with `data-channel="alpha"` is
 * the alpha ramp, `alpha-thumb` its mark.
 */
const PART_SLOTS: Readonly<Record<string, string>> = {
  area: "area",
  "area-thumb": "area-thumb",
  "area-canvas": "area-canvas",
  slider: "slider",
  "slider-thumb": "slider-thumb",
  "alpha-thumb": "alpha-slider-thumb",
  "eye-dropper": "eye-dropper",
  input: "input",
  swatch: "swatch",
  swatches: "swatches",
  "swatch-item": "swatch-item",
  "channel-input": "channel-input",
};

/** The order the rgb channel inputs are rendered in, which names each part. */
const CHANNEL_INDEX: Readonly<Record<string, number>> = { red: 0, green: 1, blue: 2 };

/** Attributes that address a part rather than land on its element. */
const ADDRESS_ATTRIBUTES = new Set([PART_ATTRIBUTE, "data-value", "data-channel"]);

function attributesOf(element: Element): Record<string, string> {
  const out: Record<string, string> = {};
  for (const attribute of element.attributes) {
    if (!ADDRESS_ATTRIBUTES.has(attribute.name)) out[attribute.name] = attribute.value;
  }
  return out;
}

/** One light-DOM element as a part, with the address its data attributes name. */
function partFor(
  element: Element,
  context: StrictElementContext,
  presets: readonly string[],
): Child {
  const written = element.getAttribute(PART_ATTRIBUTE) ?? "";
  const channel = element.getAttribute("data-channel");
  let name = PART_SLOTS[written];
  if (name === undefined) {
    throw new Error(
      `<bevelo-color-picker>: ${PART_ATTRIBUTE}="${written}" is not a part. The parts are: ${Object.keys(PART_SLOTS).join(", ")}.`,
    );
  }
  let address: { index: number } | undefined;
  if (name === "slider" && channel === "alpha") {
    name = "alpha-slider";
  } else if (name === "swatch-item") {
    const value = element.getAttribute("data-value");
    const index = value === null ? -1 : presets.indexOf(value);
    if (index === -1) {
      throw new Error(
        `<bevelo-color-picker>: the swatch item${value === null ? "" : ` "${value}"`} needs the value of a preset this picker renders. The presets are: ${presets.join(", ") || "none"}. Write the colour as data-value, and list it in the picker's presets.`,
      );
    }
    address = { index };
  } else if (name === "channel-input") {
    const index = channel === null ? undefined : CHANNEL_INDEX[channel];
    if (index === undefined) {
      throw new Error(
        `<bevelo-color-picker>: data-channel="${String(channel)}" on a channel input must be "red", "green" or "blue", the three the rgb model has.`,
      );
    }
    address = { index };
  }
  return context.part(name, composedChildren(element.childNodes, context, presets), attributesOf(element), address);
}

/** The host's light-DOM tree as description children, parts swapped in. */
function composedChildren(
  nodes: Iterable<Node>,
  context: StrictElementContext,
  presets: readonly string[],
): Child[] {
  const out: Child[] = [];
  for (const node of nodes) {
    if (node.nodeType === 3) {
      out.push(node.textContent ?? "");
    } else if (node.nodeType === 1) {
      const element = node as Element;
      out.push(
        element.hasAttribute(PART_ATTRIBUTE)
          ? partFor(element, context, presets)
          : {
              tag: element.localName,
              attrs: attributesOf(element),
              children: composedChildren(element.childNodes, context, presets),
            },
      );
    }
  }
  return out;
}

export const UiColorPickerElement = defineStrictElement(colorPickerPrimitive, {
  tag: "bevelo-color-picker",
  form: formField("value"),
  events: {
    onChange: "bevelo-change",
  },
  compose: (context) => {
    const { part, slot, instance, options } = context;
    const presets = (options.presets ?? []) as readonly string[];
    if (options.parts === true) {
      return [part("root", composedChildren(slot, context, presets))];
    }
    const open = (instance.get() as { open?: boolean }).open === true;
    const text = (instance.part("value")?.state as { text?: string } | undefined)?.text ?? "";
    const row = part("row", [part("trigger", [part("trigger-swatch")]), part("value", [text])]);
    const body: Child[] = open
      ? [
          part("area", [part("area-thumb")]),
          part("slider", [part("slider-thumb")]),
          part("input"),
          part("swatches", presets.map((preset, index) => part("swatch-item", [], { key: `${preset}:${index}` }, { index }))),
          part("preview"),
        ]
      : [];
    const panel = part("panel", [...body, part("panel-content", slot)], { style: PANEL_STYLE });
    return [part("root", [row]), portalled(panel)];
  },
});

/** The element's `api`: the primitive's, plus a colour by text and focus. */
export type ColorPickerApi = PrimitiveColorPickerApi & {
  /** Commits a colour written in any format `parseColor` reads; an unreadable one is ignored. */
  setValue(value: string): void;
  /** Moves focus into the picker: the trigger, or the first focusable part when composed. */
  focus(): void;
};

/** What `focus()` lands on, in document order inside the element. */
const FOCUSABLE =
  '[data-part="trigger"], [tabindex="0"], input:not([disabled]), button:not([disabled])';

// The strict element's `api` getter returns the primitive's api; the picker's
// adds two methods, so the getter is wrapped here, once per instance api.
const primitiveApi = Object.getOwnPropertyDescriptor(UiColorPickerElement.prototype, "api")?.get;
const pickerApis = new WeakMap<object, ColorPickerApi>();
if (primitiveApi !== undefined) {
  Object.defineProperty(UiColorPickerElement.prototype, "api", {
    configurable: true,
    get(this: HTMLElement): ColorPickerApi {
      const api = primitiveApi.call(this) as PrimitiveColorPickerApi;
      let wrapped = pickerApis.get(api);
      if (wrapped === undefined) {
        wrapped = {
          ...api,
          setValue: (next: string) => {
            const parsed = parseColor(next);
            if (parsed !== undefined) {
              api.commit(rgbToHsv(hexToRgb(parsed)));
            }
          },
          focus: () => {
            this.querySelector<HTMLElement>(FOCUSABLE)?.focus();
          },
        };
        pickerApis.set(api, wrapped);
      }
      return wrapped;
    },
  });
}

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-color-picker": InstanceType<typeof UiColorPickerElement>;
  }
}
