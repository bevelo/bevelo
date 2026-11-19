// A colour picker: a trigger that shows the current colour, and a panel with a
// saturation/brightness square, a hue slider, a hex field, presets and a preview.
//
// The colour maths lives in the foundation (../foundation/color): every format,
// conversion and the WCAG contrast functions are testable without a picker, and
// a host that only needs "is this readable" does not mount a component. What
// stays here is the input geometry — a point in this widget's square or hue
// strip — and the component itself. The component keeps the HSV alongside the
// hex because hue is not recoverable from a hex: dragging saturation to zero
// would otherwise make the hue slider jump to red.
//
// The panel is portalled and positioned by the positioning engine against the
// trigger, so a clipped ancestor cannot cut it off. It is a dialog even though
// it is not modal: it holds interactive controls, and a screen reader has to be
// told to stop reading the form underneath.
//
// Keys are the engine's keyboard contract: arrows adjust by one, Shift by ten,
// and the square maps Left/Right to saturation and Up/Down to brightness, which
// is the APG's two-axis reading of a 2-D control.
//
// @stable — follows semver.

import { PANEL_SLOT, defineComponent, panelSlot, prop } from "../component";
import type { Slots } from "../component";
import { clampNumber, roundNumber } from "../foundation/number";
import {
  COLOR_FORMATS,
  formatColor,
  hexToRgb,
  hsvToRgb,
  parseColor,
  rgbToHex,
  rgbToHsv,
} from "../foundation/color";
import type { Hsv, Rgba } from "../foundation/color";
import { positionElement } from "../engines/positioning";
import type { PositionBinding } from "../engines/positioning";
import { bindDismissals, focusFirst } from "../platform";
import { createArea } from "../interactions";
import type { Child } from "../render";

// The names the picker already published stay importable from here, so a host
// does not have to move an import when the maths moved, and the barrel keeps
// exporting them from the component it always did.
export { COLOR_FORMATS, formatColor, parseColor } from "../foundation/color";
export type { ColorFormat, Hsv, Rgba } from "../foundation/color";

/** The rgba behind a colour string; shorthand, alpha and any form parseColor
 * accepts are read, and an unusable string reads as black. */
export function hexToRgba(hex: string): Rgba {
  return hexToRgb(hex);
}

/** The HSV a hex string names. An unusable string reads as black. */
export function hexToHsv(hex: string): Hsv {
  return rgbToHsv(hexToRgb(hex));
}

/** The hex a HSV names, with an alpha pair only when the colour is not opaque. */
export function hsvToHex(hsv: Hsv): string {
  return rgbToHex(hsvToRgb(hsv));
}

/** The HSV a point in a 2-D square names: x is saturation, y is value upside
 * down, because the top of the square is full brightness. */
export function saturationValueFromPoint(
  point: { clientX: number; clientY: number },
  rect: { left: number; top: number; width: number; height: number },
): { s: number; v: number } {
  const s =
    rect.width <= 0 ? 0 : clampNumber((point.clientX - rect.left) / rect.width, 0, 1);
  const v =
    rect.height <= 0 ? 0 : clampNumber(1 - (point.clientY - rect.top) / rect.height, 0, 1);
  return { s: roundNumber(s, 2), v: roundNumber(v, 2) };
}

/** The hue a point on a horizontal hue strip names. */
export function hueFromPoint(
  point: { clientX: number },
  rect: { left: number; width: number },
): number {
  if (rect.width <= 0) {
    return 0;
  }
  const ratio = clampNumber((point.clientX - rect.left) / rect.width, 0, 1);
  return Math.round(ratio * 360);
}

// ---------------------------------------------------------------------------
// The component
// ---------------------------------------------------------------------------

export type ColorPickerStates = "closed" | "open";

export interface ColorPickerEvents {
  open: undefined;
  close: undefined;
  toggle: undefined;
}

type NoContext = Record<never, never>;

const SQUARE_STEP = 0.01;
const HUE_STEP = 1;
const LARGE_MULTIPLIER = 10;

/** The rgb channels a composed picker offers as number inputs, in the order the
 * reference lists them, with the reader for each one's current value. */
const CHANNEL_INPUTS = [
  ["red", "Red", (rgba: Rgba): number => rgba.r],
  ["green", "Green", (rgba: Rgba): number => rgba.g],
  ["blue", "Blue", (rgba: Rgba): number => rgba.b],
] as const;

export const colorPicker = defineComponent({
  name: "color-picker",
  props: {
    /** Controlled hex colour. Left out, the picker keeps its own copy. */
    value: prop.data<string>(),
    /** Starting colour when the host does not control it. */
    defaultValue: prop.text("#000000"),
    /** How the trigger writes the colour out. */
    format: prop.choice(COLOR_FORMATS, "hex"),
    disabled: prop.boolean(false),
    /** Accessible name for the trigger, and the stem of the panel's name. */
    label: prop.text(""),
    /** Swatches offered at the bottom of the panel. */
    presets: prop.list<string>([]),
    /** Composed mode: the host places the part components, so the component
     * renders the reference's inline structure - the area, the hue slider, the
     * hex field, the swatch, the presets and the channel inputs - with no
     * trigger and no panel, and each part takes one of those elements over. The
     * React composition root sets it; a host writing its own adapter sets it
     * too. Left false, the component renders its trigger and its panel exactly
     * as before. */
    parts: prop.boolean(false),
    onChange: prop.fn<(value: string) => void>().aliasedAs("onValueChange"),
  },
  setup({ props, scope, machine, signal }) {
    let root: HTMLElement | undefined;
    let panel: HTMLElement | undefined;
    let trigger: HTMLElement | undefined;
    const slots: Slots = {};

    const initial = parseColor(props.peek().value ?? "") ?? parseColor(props.peek().defaultValue) ?? "#000000";
    const color = signal(initial);
    // Hue survives a saturation of zero only because it is kept here rather than
    // recomputed from the hex on every render.
    const hsv = signal(hexToHsv(initial));

    const m = machine<ColorPickerStates, NoContext, ColorPickerEvents>({
      initial: "closed",
      create: () => ({}),
      states: {
        closed: {
          on: {
            open: { guard: () => !props.peek().disabled, to: "open" },
            toggle: { guard: () => !props.peek().disabled, to: "open" },
          },
        },
        open: {
          on: {
            close: { to: "closed" },
            toggle: { to: "closed" },
          },
        },
      },
    });

    // The host's value is the source of truth whenever it is present: copying it
    // into the signal keeps the HSV (and therefore the hue) derived from the same
    // colour the trigger shows.
    scope.effect(() => {
      const given = props().value;
      if (given === undefined) {
        return;
      }
      const parsed = parseColor(given);
      if (parsed === undefined || parsed === color.peek()) {
        return;
      }
      color.set(parsed);
      hsv.set(hexToHsv(parsed));
    });

    // A veto closes an open panel and stops it reopening; rendering already
    // treats disabled as closed, and the machine has to agree or the old state
    // would come back when the prop is lifted.
    scope.effect(() => {
      const p = props();
      if (p.disabled && m.state() === "open") {
        m.send("close", undefined);
      }
    });

    const isOpen = (): boolean => !props.peek().disabled && m.state() === "open";

    const commit = (next: Hsv): void => {
      const p = props.peek();
      if (p.disabled) {
        return;
      }
      const hex = hsvToHex(next);
      hsv.set(next);
      if (hex === color.peek()) {
        return;
      }
      color.set(hex);
      p.onChange?.(hex);
    };

    /** Writes one rgb channel of the current colour, keeping the others whole.
     * The composed picker's channel inputs are the only caller: the whole
     * component has one hex field and no per-channel surface. */
    const setChannel = (channel: "red" | "green" | "blue", value: number): void => {
      if (!Number.isFinite(value)) {
        return;
      }
      const rgb = hexToRgba(color.peek());
      const byte = Math.round(clampNumber(value, 0, 255));
      commit(
        hexToHsv(
          rgbToHex({
            r: channel === "red" ? byte : rgb.r,
            g: channel === "green" ? byte : rgb.g,
            b: channel === "blue" ? byte : rgb.b,
            a: rgb.a,
          }),
        ),
      );
    };

    /** The element a pointer event is about, found from its target.
     *
     * The kit's own listeners are native, so currentTarget is the element they
     * are attached to. A composed part's listeners are React's, and React
     * delivers through one root listener: by the time the handler runs,
     * currentTarget is the adapter's container, not the host's area. The target
     * is the same node either way, so the element is looked up from it. */
    const pointerTarget = <Element_ extends Element>(
      event: Event,
      selector: string,
    ): Element_ | undefined => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return undefined;
      }
      const found = target.closest(selector);
      return found === null ? undefined : (found as Element_);
    };

    // The two pads are the shared pad behaviour: press jumps, drag follows,
    // every position commits live through the same hsv signal the keyboard
    // uses. `press` is the declarative door — it works on the composed parts
    // too, where no scope exists for `bind` to delegate from.
    const squarePad = createArea<{ s: number; v: number }>({
      map: ({ x, y }) => ({
        s: roundNumber(clampNumber(x, 0, 1), 2),
        v: roundNumber(clampNumber(1 - y, 0, 1), 2),
      }),
      change: (point) => {
        const current = hsv.peek();
        commit({ h: current.h, s: point.s, v: point.v, a: current.a });
      },
      disabled: () => props.peek().disabled,
    });
    const huePad = createArea<number>({
      map: ({ x }) => Math.round(x * 360),
      change: (value) => {
        const current = hsv.peek();
        commit({ h: value === 360 ? 0 : value, s: current.s, v: current.v, a: current.a });
      },
      disabled: () => props.peek().disabled,
    });

    const accessibleName = (): string => {
      const label = props.peek().label;
      return label === "" ? "Color" : label;
    };

    // ---------------------------------------------------------------------
    // DOM side: created in mount so its effects run after the render effect.
    // ---------------------------------------------------------------------
    let active = false;
    let binding: PositionBinding | undefined;
    let releaseDismissals: (() => void) | undefined;

    const paint = (hex: string): void => {
      if (root) {
        const swatch = root.querySelector<HTMLElement>("[data-swatch]");
        if (swatch) {
          swatch.style.backgroundColor = hex;
        }
      }
      if (!panel) {
        return;
      }
      const preview = panel.querySelector<HTMLElement>("[data-preview]");
      if (preview) {
        preview.style.backgroundColor = hex;
      }
      for (const preset of panel.querySelectorAll<HTMLElement>("[data-preset]")) {
        const value = preset.getAttribute("data-preset");
        if (value !== null) {
          preset.style.backgroundColor = value;
        }
      }
    };

    const activate = (): void => {
      if (!panel || active) {
        return;
      }
      active = true;
      releaseDismissals = bindDismissals(panel, (reason, event) => {
        // A press on the trigger is the host's own toggle; closing here would
        // make the same click reopen the panel from its handler.
        if (reason === "outside-press" && trigger && event.target instanceof Node) {
          if (trigger.contains(event.target)) {
            return false;
          }
        }
        m.send("close", undefined);
        return true;
      });
      if (trigger) {
        binding = positionElement(trigger, panel, { placement: "bottom-start" });
      }
      // The panel's contents are created when it opens, so the colours have to be
      // painted here as well; the effect only covers changes while it is open.
      paint(color.peek());
      focusFirst(panel, { fallback: panel });
    };

    const deactivate = (): void => {
      if (!active) {
        return;
      }
      active = false;
      releaseDismissals?.();
      releaseDismissals = undefined;
      binding?.destroy();
      binding = undefined;
      panel?.removeAttribute("data-placement");
    };

    const panelRef = (node: Element | null): void => {
      panel = node instanceof HTMLElement ? node : undefined;
    };
    const triggerRef = (node: Element | null): void => {
      trigger = node instanceof HTMLElement ? node : undefined;
    };

    return {
      slots,
      api: {
        /** The colour in effect, as a normalized hex string. */
        value(): string {
          return color.peek();
        },
        open(): void {
          m.send("open", undefined);
        },
        close(): void {
          m.send("close", undefined);
        },
        toggle(): void {
          m.send("toggle", undefined);
        },
        isOpen,
      },
      view() {
        const p = props();
        const hex = color();
        const current = hsv();
        const open = isOpen();
        const name = accessibleName();
        const disabled = p.disabled;
        // Composed mode: the host owns the elements through the part
        // components, so the instance renders the reference's inline structure -
        // the area, the hue slider, the hex field, the swatch, the presets and
        // the channel inputs - and no trigger and no panel. The parts take these
        // elements over one by one; none of them is ever inserted, because a
        // composed instance's element is not in the document (the composition
        // root renders the host's elements instead). Keeping the reference's
        // chrome in the description is what gives every part something to read:
        // its ARIA, its state and its listeners.
        const composed = p.parts;
        const percentage = (value: number): number => Math.round(value * 100);
        const share = (value: number, max: number): number =>
          max === 0 ? 0 : Math.round((value / max) * 10000) / 100;
        const inline = (declarations: string): string | undefined =>
          composed ? declarations : undefined;

        const presetButtons: Child[] = p.presets.map((preset, index) => ({
          tag: "button",
          key: `preset-${index}`,
          attrs: {
            type: "button",
            "data-preset": preset,
            "data-slot": "color-picker-swatch-item",
            "data-part": "swatch-item",
            // A composed part is painted from its description (the instance
            // never writes to the host's node), so the colour travels as an
            // inline style there; the whole component paints the node itself.
            style: inline(`background-color: ${preset}`),
            "aria-label": `Use ${preset}`,
            disabled: disabled ? true : undefined,
          },
          on: {
            click: () => {
              const parsed = parseColor(preset);
              if (parsed !== undefined) {
                commit(hexToHsv(parsed));
              }
            },
          },
        }));

        // The presets sit in one listbox, the reference's ColorPickerSwatches:
        // it is the part that owns the roving focus and the name, while each
        // button is a swatch item.
        const swatchesElement: Child | null =
          presetButtons.length === 0
            ? null
            : {
                tag: "div",
                key: "swatches",
                attrs: {
                  // A group, not a listbox: the items are buttons, and a
                  // listbox whose children are not options is the wrong role.
                  role: "group",
                  "aria-label": "Presets",
                  "data-part": "swatches",
                  "data-slot": "color-picker-swatches",
                  "data-disabled": disabled ? "" : undefined,
                  // The list owns no box: the presets lay out where they would
                  // without it - the panel's grid cells, or the host's own row -
                  // and a host that wants a grid styles the part it was given.
                  // (The same reason a panel slot is display: contents.)
                  style: "display: contents",
                },
                children: presetButtons,
              };

        // The two-channel surface. Its thumb is a real element now, so a host
        // can place it (the reference's ColorPickerAreaThumb); in the whole
        // component the paint is the stylesheet's job and the thumb stays a part
        // the panel does not render.
        const areaThumb: Child = {
          tag: "span",
          key: "area-thumb",
          attrs: {
            "aria-hidden": "true",
            "data-part": "area-thumb",
            "data-slot": "color-picker-area-thumb",
            "data-saturation": percentage(current.s),
            "data-brightness": percentage(current.v),
            style: inline(
              `position: absolute; left: ${percentage(current.s)}%; top: ${percentage(1 - current.v)}%;`,
            ),
          },
        };
        // A canvas for the channels no gradient can draw. The kit's own area is
        // painted by CSS, so the canvas stays transparent here; it exists so a
        // host that layers the reference's own painter has the element, and it
        // never takes the pointer.
        const areaCanvas: Child = {
          tag: "canvas",
          key: "area-canvas",
          attrs: {
            "aria-hidden": "true",
            "data-part": "area-canvas",
            "data-slot": "color-picker-area-canvas",
            style: inline("position: absolute; inset: 0; pointer-events: none;"),
          },
        };
        const areaElement: Child = {
          tag: "div",
          key: "area",
          attrs: {
            role: "slider",
            tabindex: disabled ? undefined : 0,
            "aria-label": "Saturation and brightness",
            "aria-valuemin": 0,
            "aria-valuemax": 100,
            "aria-valuenow": percentage(current.s),
            "aria-valuetext": `Saturation ${percentage(current.s)}%, brightness ${percentage(current.v)}%`,
            "aria-disabled": disabled ? "true" : undefined,
            "data-square": "",
            "data-part": "area",
            "data-slot": "color-picker-area",
            "data-saturation": percentage(current.s),
            "data-brightness": percentage(current.v),
            style: inline("position: relative;"),
          },
          ...(composed ? { children: [areaCanvas, areaThumb] } : {}),
          on: {
            keydown: (event) => {
              if (!(event instanceof KeyboardEvent) || props.peek().disabled) {
                return;
              }
              const step = event.shiftKey ? SQUARE_STEP * LARGE_MULTIPLIER : SQUARE_STEP;
              let s = current.s;
              let v = current.v;
              let handled = true;
              if (event.key === "ArrowLeft") {
                s -= step;
              } else if (event.key === "ArrowRight") {
                s += step;
              } else if (event.key === "ArrowUp") {
                v += step;
              } else if (event.key === "ArrowDown") {
                v -= step;
              } else {
                handled = false;
              }
              if (!handled) {
                return;
              }
              event.preventDefault();
              commit({
                h: current.h,
                s: roundNumber(clampNumber(s, 0, 1), 2),
                v: roundNumber(clampNumber(v, 0, 1), 2),
                a: current.a,
              });
            },
            pointerdown: (event) => {
              if (!(event instanceof PointerEvent) || props.peek().disabled) {
                return;
              }
              const pad = pointerTarget<HTMLElement>(event, "[data-square]");
              if (pad === undefined) {
                return;
              }
              event.preventDefault();
              pad.focus();
              squarePad.press(event, pad);
            },
          },
        };

        // The hue track and its thumb, the reference's ColorPickerSlider and
        // ColorPickerSliderThumb. The reference names the channel on the
        // element, so a host reading either side of the port keeps its import.
        const sliderThumb: Child = {
          tag: "span",
          key: "slider-thumb",
          attrs: {
            "aria-hidden": "true",
            "data-part": "slider-thumb",
            "data-slot": "color-picker-slider-thumb",
            "data-channel": "hue",
            "data-percent": share(current.h, 360),
            style: inline(
              `position: absolute; left: ${share(current.h, 360)}%; top: 50%;`,
            ),
          },
        };
        const hueElement: Child = {
          tag: "div",
          key: "hue",
          attrs: {
            role: "slider",
            tabindex: disabled ? undefined : 0,
            "aria-label": "Hue",
            "aria-orientation": "horizontal",
            "aria-valuemin": 0,
            "aria-valuemax": 360,
            "aria-valuenow": Math.round(current.h),
            "aria-valuetext": `Hue ${Math.round(current.h)} degrees`,
            "aria-disabled": disabled ? "true" : undefined,
            "data-hue": "",
            "data-part": "slider",
            "data-slot": "color-picker-slider",
            "data-channel": "hue",
            "data-percent": share(current.h, 360),
            style: inline("position: relative;"),
          },
          ...(composed ? { children: [sliderThumb] } : {}),
          on: {
            keydown: (event) => {
              if (!(event instanceof KeyboardEvent) || props.peek().disabled) {
                return;
              }
              const step = event.shiftKey ? HUE_STEP * LARGE_MULTIPLIER : HUE_STEP;
              let hue = current.h;
              let handled = true;
              if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
                hue -= step;
              } else if (event.key === "ArrowRight" || event.key === "ArrowUp") {
                hue += step;
              } else if (event.key === "Home") {
                hue = 0;
              } else if (event.key === "End") {
                // 360 is the far end of the slider and the same colour as
                // 0; keeping the number the user asked for is what the
                // thumb should show.
                hue = 360;
              } else {
                handled = false;
              }
              if (!handled) {
                return;
              }
              event.preventDefault();
              commit({
                h: event.key === "End" ? 360 : ((hue % 360) + 360) % 360,
                s: current.s,
                v: current.v,
                a: current.a,
              });
            },
            pointerdown: (event) => {
              if (!(event instanceof PointerEvent) || props.peek().disabled) {
                return;
              }
              const pad = pointerTarget<HTMLElement>(event, "[data-hue]");
              if (pad === undefined) {
                return;
              }
              event.preventDefault();
              pad.focus();
              huePad.press(event, pad);
            },
          },
        };

        const inputElement: Child = {
          tag: "input",
          key: "input",
          attrs: {
            type: "text",
            "aria-label": "Hex color value",
            "data-hex": "",
            "data-part": "input",
            "data-slot": "color-picker-input",
            value: hsvToHex(current),
            disabled: disabled ? true : undefined,
            spellcheck: "false",
            autocomplete: "off",
          },
          on: {
            input: (event) => {
              const target = event.target;
              if (!(target instanceof HTMLInputElement) || props.peek().disabled) {
                return;
              }
              const parsed = parseColor(target.value);
              if (parsed !== undefined) {
                commit(hexToHsv(parsed));
              }
            },
          },
        };

        // The colour itself, as an element a host can place. The whole component
        // keeps it inside the trigger (the reference clamps the trigger to the
        // swatch), so the standalone one belongs to the composed form.
        const swatchElement: Child | null = composed
          ? {
              tag: "span",
              key: "swatch",
              attrs: {
                role: "img",
                "aria-label": `Color ${hex}`,
                "data-swatch": "",
                "data-part": "swatch",
                "data-slot": "color-picker-swatch",
                style: inline(`background-color: ${hex}`),
              },
            }
          : null;

        // The per-channel inputs, the reference's ColorPickerChannelInput: one
        // number input per rgb channel, in the units people read them in. They
        // belong to the composed form, where the host decides which channels it
        // shows; the convenience panel keeps its single hex field.
        const channelInputs: Child[] = composed
          ? CHANNEL_INPUTS.map(([channel, label, read]) => {
              const rgba = hexToRgba(hex);
              return {
              tag: "input",
              key: `channel-${channel}`,
              attrs: {
                type: "number",
                inputmode: "decimal",
                min: 0,
                max: 255,
                step: 1,
                value: Math.round(read(rgba)),
                "aria-label": label,
                "data-channel": channel,
                "data-part": "channel-input",
                "data-slot": "color-picker-channel-input",
                disabled: disabled ? true : undefined,
              },
              on: {
                input: (event) => {
                  const target = event.target;
                  if (!(target instanceof HTMLInputElement)) {
                    return;
                  }
                  setChannel(channel, target.valueAsNumber);
                },
              },
              };
            })
          : [];

        // A composed picker is a group, not a popover: its parts *are* its body,
        // so there is nothing to trigger and nothing to open. The convenience
        // form keeps the trigger and its portalled panel below.
        if (composed) {
          return {
            tag: "div",
            attrs: {
              role: "group",
              // The group is named when the host named the picker: a composed
              // picker has no trigger to carry the label, so it lands here.
              "aria-label": p.label === "" ? undefined : p.label,
              "data-slot": "color-picker",
              "data-disabled": disabled ? "" : undefined,
              "data-format": p.format,
              "data-color": hex,
            },
            children: [
              areaElement,
              hueElement,
              inputElement,
              ...(swatchElement === null ? [] : [swatchElement]),
              ...(swatchesElement === null ? [] : [swatchesElement]),
              ...channelInputs,
            ],
          };
        }

        const panelDescription: Child = {
          tag: "div",
          portal: true,
          ref: panelRef,
          attrs: {
            role: "dialog",
            "data-slot": "popover-content",
            "aria-label": `${name} picker`,
            "data-state": open ? "open" : "closed",
            hidden: open ? undefined : true,
            tabindex: -1,
          },
          children: open
            ? [
                areaElement,
                hueElement,
                inputElement,
                ...(swatchesElement === null ? [] : [swatchesElement]),
                {
                  tag: "span",
                  key: "preview",
                  attrs: { "data-preview": "", "aria-hidden": "true" },
                },
                // The panel slot closes the body: the host's parts (a swatches
                // row, an eyedropper, a channel input) follow the generated
                // chrome instead of replacing it. It renders in both states and
                // is keyed because the panel's children change length when it
                // opens, which is what keeps the host's nodes attached.
                panelSlot(slots, "div", PANEL_SLOT),
              ]
            : [panelSlot(slots, "div", PANEL_SLOT)],
        };

        // The trigger holds the swatch and nothing else: the reference's
        // `[data-slot="popover-trigger"]` is clamped to the swatch's square, so
        // the formatted value cannot live inside it. The value is its own
        // `color-picker-value` element beside the trigger, which is also the
        // element a composing host renders itself.
        const trigger: Child = {
          tag: "button",
          key: "trigger",
          ref: triggerRef,
          attrs: {
            type: "button",
            "data-trigger": "",
            "data-slot": "popover-trigger",
            "aria-haspopup": "dialog",
            "aria-expanded": open ? "true" : "false",
            "aria-label": name,
            "aria-disabled": disabled ? "true" : undefined,
            disabled: disabled ? true : undefined,
            "data-disabled": disabled ? "" : undefined,
          },
          on: {
            click: () => {
              m.send("toggle", undefined);
            },
            keydown: (event) => {
              if (!(event instanceof KeyboardEvent) || props.peek().disabled) {
                return;
              }
              if (event.key === "ArrowDown" || event.key === "Enter") {
                event.preventDefault();
                m.send("open", undefined);
              }
            },
          },
          children: [
            {
              tag: "span",
              attrs: {
                "data-swatch": "",
                "data-part": "swatch",
                "data-slot": "color-picker-swatch",
                "aria-hidden": "true",
              },
            },
          ],
        };

        // The trigger and its value sit in the reference's own row slot, so a
        // convenience picker still reads as one line: swatch, then the text.
        const triggerRow: Child = {
          tag: "div",
          attrs: { "data-slot": "row" },
          children: [
            trigger,
            {
              tag: "span",
              attrs: { "data-slot": "color-picker-value", "data-value": hex },
              children: [formatColor(hex, p.format)],
            },
          ],
        };

        return {
          tag: "div",
          attrs: {
            "data-slot": "color-picker",
            "data-state": open ? "open" : "closed",
            "data-disabled": disabled ? "" : undefined,
            "data-format": p.format,
            "data-color": hex,
          },
          children: [triggerRow, panelDescription],
        };
      },
      mount(element) {
        root = element;
        if (panel) {
          panel.style.position = "fixed";
          panel.style.left = "0";
          panel.style.top = "0";
        }
        paint(color.peek());

        // Colours reach CSS only here: attributes say *which* colour, a stylesheet
        // paints it, and the few inline writes the kit does keep the demo honest.
        scope.effect(() => {
          paint(color());
        });

        // Runs after the render effect on every flush, so activation sees the
        // panel already patched with its children and unhidden.
        scope.effect(() => {
          const open = isOpen();
          if (open && !active) {
            activate();
          } else if (!open && active) {
            deactivate();
          }
        });

        return () => {
          deactivate();
          squarePad.dispose();
          huePad.dispose();
          // The panel lives under the layer root, so removing the host's element
          // would otherwise leave it behind as a hidden orphan.
          panel?.remove();
          root = undefined;
          panel = undefined;
          trigger = undefined;
        };
      },
    };
  },
});