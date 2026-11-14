// A colour picker: a trigger that shows the current colour, and a panel with a
// saturation/brightness square, a hue slider, a hex field, presets and a preview.
//
// The colour maths is a pure section at the top of this file: hex in, HSV or a
// formatted string out. Nothing there touches the DOM, so every conversion and
// every acceptance rule for a typed value is testable on its own. The component
// keeps the HSV alongside the hex because hue is not recoverable from a hex:
// dragging saturation to zero would otherwise make the hue slider jump to red.
//
// The panel is portalled and positioned by the positioning engine against the
// trigger, so a clipped ancestor cannot cut it off. It is a dialog even though
// it is not modal: it holds interactive controls, and a screen reader has to be
// told to stop reading the form underneath.
//
// Keys are the engine's keyboard contract: arrows adjust by one, Shift by ten,
// and the square maps Left/Right to saturation and Up/Down to brightness, which
// is the APG's two-axis reading of a 2-D control.

import { defineComponent, prop } from "../component";
import { positionElement } from "../engines/positioning";
import type { PositionBinding } from "../engines/positioning";
import { bindDismissals, focusFirst } from "../platform";
import type { Child } from "../render";

// ---------------------------------------------------------------------------
// Colour maths (pure)
// ---------------------------------------------------------------------------

export const COLOR_FORMATS = ["hex", "rgb", "hsl"] as const;

export type ColorFormat = (typeof COLOR_FORMATS)[number];

/** Hue in degrees [0, 360); saturation, value and alpha in [0, 1]. */
export interface Hsv {
  readonly h: number;
  readonly s: number;
  readonly v: number;
  readonly a: number;
}

export interface Rgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

const HEX_COLOR = /^#?([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB_FUNCTION = /^rgba?\(([^)]*)\)$/i;
const HSL_FUNCTION = /^hsla?\(([^)]*)\)$/i;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function byte(value: number): number {
  return Math.round(clamp(value, 0, 255));
}

function hexByte(value: number): string {
  return byte(value).toString(16).padStart(2, "0");
}

function parts(body: string): string[] {
  return body
    .split(/[\s,/]+/)
    .map((part) => part.trim())
    .filter((part) => part !== "");
}

function numberPart(text: string): number | undefined {
  const value = Number.parseFloat(text);
  return Number.isFinite(value) ? value : undefined;
}

function alphaPart(text: string | undefined): number {
  if (text === undefined) {
    return 1;
  }
  const parsed = numberPart(text);
  if (parsed === undefined) {
    return 1;
  }
  return clamp(text.endsWith("%") ? parsed / 100 : parsed, 0, 1);
}

function rgbToHex(rgba: Rgba): string {
  const base = `#${hexByte(rgba.r)}${hexByte(rgba.g)}${hexByte(rgba.b)}`;
  return rgba.a >= 1 ? base : `${base}${hexByte(rgba.a * 255)}`;
}

/** The rgba behind a hex string; shorthand and alpha are accepted. */
export function hexToRgba(hex: string): Rgba {
  const normalized = parseColor(hex) ?? "#000000";
  const digits = normalized.slice(1);
  const alpha = digits.length === 8 ? Number.parseInt(digits.slice(6, 8), 16) / 255 : 1;
  return {
    r: Number.parseInt(digits.slice(0, 2), 16),
    g: Number.parseInt(digits.slice(2, 4), 16),
    b: Number.parseInt(digits.slice(4, 6), 16),
    a: Math.round(alpha * 100) / 100,
  };
}

function rgbaToHsv(rgba: Rgba): Hsv {
  const r = rgba.r / 255;
  const g = rgba.g / 255;
  const b = rgba.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let h = 0;
  if (delta !== 0) {
    if (max === r) {
      h = 60 * (((g - b) / delta) % 6);
    } else if (max === g) {
      h = 60 * ((b - r) / delta + 2);
    } else {
      h = 60 * ((r - g) / delta + 4);
    }
  }
  if (h < 0) {
    h += 360;
  }
  return {
    h,
    s: max === 0 ? 0 : delta / max,
    v: max,
    a: rgba.a,
  };
}

function hsvToRgba(hsv: Hsv): Rgba {
  const h = (((hsv.h % 360) + 360) % 360) / 60;
  const s = clamp(hsv.s, 0, 1);
  const v = clamp(hsv.v, 0, 1);
  const chroma = v * s;
  const x = chroma * (1 - Math.abs((h % 2) - 1));
  const m = v - chroma;
  let rgb: [number, number, number];
  if (h < 1) {
    rgb = [chroma, x, 0];
  } else if (h < 2) {
    rgb = [x, chroma, 0];
  } else if (h < 3) {
    rgb = [0, chroma, x];
  } else if (h < 4) {
    rgb = [0, x, chroma];
  } else if (h < 5) {
    rgb = [x, 0, chroma];
  } else {
    rgb = [chroma, 0, x];
  }
  return {
    r: byte((rgb[0] + m) * 255),
    g: byte((rgb[1] + m) * 255),
    b: byte((rgb[2] + m) * 255),
    a: Math.round(clamp(hsv.a, 0, 1) * 100) / 100,
  };
}

function rgbaToHsl(rgba: Rgba): { h: number; s: number; l: number } {
  const r = rgba.r / 255;
  const g = rgba.g / 255;
  const b = rgba.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const l = (max + min) / 2;
  if (delta === 0) {
    return { h: 0, s: 0, l: l * 100 };
  }
  const s = delta / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === r) {
    h = 60 * (((g - b) / delta) % 6);
  } else if (max === g) {
    h = 60 * ((b - r) / delta + 2);
  } else {
    h = 60 * ((r - g) / delta + 4);
  }
  if (h < 0) {
    h += 360;
  }
  return { h, s: s * 100, l: l * 100 };
}

function alphaText(alpha: number): string {
  return String(Math.round(clamp(alpha, 0, 1) * 100) / 100);
}

/**
 * Normalises any colour the kit accepts to lowercase hex, `#rrggbb` or
 * `#rrggbbaa`. Accepts hex (3, 4, 6 or 8 digits), `rgb()`/`rgba()` and
 * `hsl()`/`hsla()`, with percentages where CSS allows them. Returns undefined
 * for anything else, which is what lets a text field reject a half-typed value
 * without a throw.
 */
export function parseColor(input: string): string | undefined {
  if (typeof input !== "string") {
    return undefined;
  }
  const text = input.trim().toLowerCase();
  if (text === "") {
    return undefined;
  }

  const rgbMatch = RGB_FUNCTION.exec(text);
  if (rgbMatch) {
    const pieces = parts(rgbMatch[1] ?? "");
    if (pieces.length !== 3 && pieces.length !== 4) {
      return undefined;
    }
    const channels = pieces.slice(0, 3).map((piece) => numberPart(piece));
    if (channels.some((channel) => channel === undefined)) {
      return undefined;
    }
    const [r, g, b] = channels as number[];
    return rgbToHex({
      r: byte(r ?? 0),
      g: byte(g ?? 0),
      b: byte(b ?? 0),
      a: alphaPart(pieces[3]),
    });
  }

  const hslMatch = HSL_FUNCTION.exec(text);
  if (hslMatch) {
    const pieces = parts(hslMatch[1] ?? "");
    if (pieces.length !== 3 && pieces.length !== 4) {
      return undefined;
    }
    const [hueText, satText, lightText] = pieces as [string, string, string];
    const hue = numberPart(hueText);
    const saturation = numberPart(satText);
    const lightness = numberPart(lightText);
    if (hue === undefined || saturation === undefined || lightness === undefined) {
      return undefined;
    }
    const h = (((hue % 360) + 360) % 360) / 60;
    const s = clamp(saturation, 0, 100) / 100;
    const l = clamp(lightness, 0, 100) / 100;
    const chroma = (1 - Math.abs(2 * l - 1)) * s;
    const x = chroma * (1 - Math.abs((h % 2) - 1));
    const m = l - chroma / 2;
    let rgb: [number, number, number];
    if (h < 1) {
      rgb = [chroma, x, 0];
    } else if (h < 2) {
      rgb = [x, chroma, 0];
    } else if (h < 3) {
      rgb = [0, chroma, x];
    } else if (h < 4) {
      rgb = [0, x, chroma];
    } else if (h < 5) {
      rgb = [x, 0, chroma];
    } else {
      rgb = [chroma, 0, x];
    }
    return rgbToHex({
      r: byte((rgb[0] + m) * 255),
      g: byte((rgb[1] + m) * 255),
      b: byte((rgb[2] + m) * 255),
      a: alphaPart(pieces[3]),
    });
  }

  const hexMatch = HEX_COLOR.exec(text);
  if (!hexMatch) {
    return undefined;
  }
  let digits = hexMatch[1] ?? "";
  if (digits.length === 3 || digits.length === 4) {
    digits = [...digits].map((digit) => digit + digit).join("");
  }
  return `#${digits}`;
}

/** The HSV a hex string names. An unusable string reads as black. */
export function hexToHsv(hex: string): Hsv {
  return rgbaToHsv(hexToRgba(hex));
}

/** The hex a HSV names, with an alpha pair only when the colour is not opaque. */
export function hsvToHex(hsv: Hsv): string {
  return rgbToHex(hsvToRgba(hsv));
}

/**
 * The display string for a colour in one of the kit's formats.
 *
 * Rounded to whole rgb/hsl channels and a two-decimal alpha, because this is
 * what the trigger shows a person: `#ff0000`, `rgb(255, 0, 0)`,
 * `hsl(0, 100%, 50%)`, and the `rgba()`/`hsla()` forms only when the colour
 * is translucent.
 */
export function formatColor(hex: string, format: ColorFormat): string {
  const normalized = parseColor(hex) ?? "#000000";
  if (format === "hex") {
    return normalized;
  }
  const rgba = hexToRgba(normalized);
  if (format === "rgb") {
    return rgba.a >= 1
      ? `rgb(${rgba.r}, ${rgba.g}, ${rgba.b})`
      : `rgba(${rgba.r}, ${rgba.g}, ${rgba.b}, ${alphaText(rgba.a)})`;
  }
  const hsl = rgbaToHsl(rgba);
  const h = Math.round(hsl.h);
  const s = Math.round(hsl.s);
  const l = Math.round(hsl.l);
  return rgba.a >= 1
    ? `hsl(${h}, ${s}%, ${l}%)`
    : `hsla(${h}, ${s}%, ${l}%, ${alphaText(rgba.a)})`;
}

/** The HSV a point in a 2-D square names: x is saturation, y is value upside
 * down, because the top of the square is full brightness. */
export function saturationValueFromPoint(
  point: { clientX: number; clientY: number },
  rect: { left: number; top: number; width: number; height: number },
): { s: number; v: number } {
  const s = rect.width <= 0 ? 0 : clamp((point.clientX - rect.left) / rect.width, 0, 1);
  const v = rect.height <= 0 ? 0 : clamp(1 - (point.clientY - rect.top) / rect.height, 0, 1);
  return { s: Math.round(s * 100) / 100, v: Math.round(v * 100) / 100 };
}

/** The hue a point on a horizontal hue strip names. */
export function hueFromPoint(
  point: { clientX: number },
  rect: { left: number; width: number },
): number {
  if (rect.width <= 0) {
    return 0;
  }
  const ratio = clamp((point.clientX - rect.left) / rect.width, 0, 1);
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
    onValueChange: prop.fn<(value: string) => void>(),
  },
  setup({ props, scope, machine, signal }) {
    let root: HTMLElement | undefined;
    let panel: HTMLElement | undefined;
    let trigger: HTMLElement | undefined;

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
      p.onValueChange?.(hex);
    };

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
        const percentage = (value: number): number => Math.round(value * 100);

        const presetButtons: Child[] = p.presets.map((preset, index) => ({
          tag: "button",
          key: `preset-${index}`,
          attrs: {
            type: "button",
            "data-preset": preset,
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

        const panelDescription: Child = {
          tag: "div",
          portal: true,
          ref: panelRef,
          attrs: {
            role: "dialog",
            "aria-label": `${name} picker`,
            "data-state": open ? "open" : "closed",
            hidden: open ? undefined : true,
            tabindex: -1,
          },
          children: open
            ? [
                {
                  tag: "div",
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
                    "data-saturation": percentage(current.s),
                    "data-brightness": percentage(current.v),
                  },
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
                        s: Math.round(clamp(s, 0, 1) * 100) / 100,
                        v: Math.round(clamp(v, 0, 1) * 100) / 100,
                        a: current.a,
                      });
                    },
                    pointerdown: (event) => {
                      if (!(event instanceof PointerEvent) || props.peek().disabled) {
                        return;
                      }
                      const square = event.currentTarget;
                      if (!(square instanceof HTMLElement)) {
                        return;
                      }
                      event.preventDefault();
                      square.focus();
                      const point = saturationValueFromPoint(event, square.getBoundingClientRect());
                      commit({ h: current.h, s: point.s, v: point.v, a: current.a });
                    },
                  },
                },
                {
                  tag: "div",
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
                  },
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
                      const strip = event.currentTarget;
                      if (!(strip instanceof HTMLElement)) {
                        return;
                      }
                      event.preventDefault();
                      strip.focus();
                      const hue = hueFromPoint(event, strip.getBoundingClientRect());
                      commit({ h: hue === 360 ? 0 : hue, s: current.s, v: current.v, a: current.a });
                    },
                  },
                },
                {
                  tag: "input",
                  attrs: {
                    type: "text",
                    "aria-label": "Hex color value",
                    "data-hex": "",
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
                },
                ...presetButtons,
                {
                  tag: "span",
                  attrs: { "data-preview": "", "aria-hidden": "true" },
                },
              ]
            : [],
        };

        return {
          tag: "div",
          attrs: {
            "data-state": open ? "open" : "closed",
            "data-disabled": disabled ? "" : undefined,
            "data-format": p.format,
            "data-color": hex,
          },
          children: [
            {
              tag: "button",
              key: "trigger",
              ref: triggerRef,
              attrs: {
                type: "button",
                "data-trigger": "",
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
                  attrs: { "data-swatch": "", "aria-hidden": "true" },
                },
                {
                  tag: "span",
                  attrs: { "data-value": hex },
                  children: [formatColor(hex, p.format)],
                },
              ],
            },
            panelDescription,
          ],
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
