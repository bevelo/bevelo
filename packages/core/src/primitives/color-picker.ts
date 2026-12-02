// A colour picker, on the headless kernel: the colour, the open panel and every
// interactive part's contract, with no element of its own.
//
// The maths lives in ../foundation/color (formats, conversions, contrast) and is
// imported, not copied. What is here is the input geometry — a point in this
// widget's square or strip — and the markup contract of the reference's twelve
// parts, so React and Solid can render the same picker with the same attributes,
// listeners and state.
//
// The parts come in two shapes, and one option switches between them:
//
// - Whole (the default): the trigger row and the portalled panel. The panel
//   holds the square, the hue track, the hex field, the presets and the preview.
// - Composed (`parts: true`): the host owns every element, so the primitive
//   describes the reference's inline structure instead — the square, both
//   tracks, the hex field, the swatch, the eyedropper, the presets and the rgb
//   channel inputs — with no trigger and no panel. The React and Solid
//   composition roots set the flag; a host writing its own adapter sets it too.
//
// The kernel owns the state and the listeners. The adapter owns the element, the
// portal, the dismissals, the positioning and the focus hand-in: the view-based
// component did those in `mount`, and a DOM-free kernel cannot. `api.pressSquare`
// / `pressHue` / `pressAlpha` are the pad doors the adapter's pointer listener
// calls; they drive ../interactions/createArea, which is DOM-free until a press.
//
// The pads are created per instance and released by `api.dispose()`. The adapter
// calls it when it unmounts (there is no instance-level lifecycle hook in the
// kernel yet, plan W1-11), so a document-level pointer session never outlives
// its picker.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import {
  bindColorPickerSurface,
  colorPickerPadSessionProbe,
} from "../bindings/media-range-behavior";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import { clampNumber, roundNumber } from "../foundation/number";
import {
  formatColor,
  hexToRgb,
  hsvToRgb,
  parseColor,
  rgbToHex,
  rgbToHsv,
} from "../foundation/color";
import type { ColorFormat, Hsv, Rgba } from "../foundation/color";
import { inputKeyStroke, inputPointer, inputValue, preventInputDefault } from "../kernel/input";
import { bindAnchoredPanel, bindAnchoredTrigger } from "../bindings/anchored-panel";

/** The two states of the panel. */
export type PrimitiveColorPickerStateName = "closed" | "open";

/** The rgb channels the composed picker offers as number inputs, in the
 * reference's order, with the reader for each one's current value. */
const CHANNEL_INPUTS = [
  ["red", "Red", (rgba: Rgba): number => rgba.r],
  ["green", "Green", (rgba: Rgba): number => rgba.g],
  ["blue", "Blue", (rgba: Rgba): number => rgba.b],
] as const;

export type PrimitiveColorPickerChannel = (typeof CHANNEL_INPUTS)[number][0];

const SQUARE_STEP = 0.01;
const HUE_STEP = 1;
const LARGE_MULTIPLIER = 10;

/** The shape of the platform `EyeDropper`, which TypeScript's DOM library does
 * not declare yet. Only `open` is used, and it is the whole API. */
interface EyeDropperConstructor {
  new (): { open: () => Promise<{ sRGBHex: string }> };
}

/** Whether this browser can read a pixel from the screen. */
function hasEyeDropper(): boolean {
  return typeof (globalThis as { EyeDropper?: unknown }).EyeDropper === "function";
}

/**
 * Opens the platform picker and resolves with the colour it read.
 *
 * Undefined when the API is missing: there is no promise to await, and a caller
 * that checked `hasEyeDropper()` first never reaches this.
 */
function pickFromScreen(): Promise<string> | undefined {
  const Constructor = (globalThis as { EyeDropper?: EyeDropperConstructor }).EyeDropper;
  if (Constructor === undefined) {
    return undefined;
  }
  return new Constructor().open().then((result) => result.sRGBHex);
}

/** The HSV a hex string names. An unusable string reads as black. */
function hsvOf(hex: string): Hsv {
  return rgbToHsv(hexToRgb(hex));
}

export type PrimitiveColorPickerOptions = {
  /** Controlled hex colour. Left out, the picker keeps its own copy. */
  value?: string;
  /** Starting colour when the host does not control it. */
  defaultValue?: string;
  /** How the trigger and the field write the colour out. */
  format?: ColorFormat;
  disabled?: boolean;
  /** Accessible name for the trigger, and the stem of the panel's name. */
  label?: string;
  /** Swatches offered at the bottom of the panel. */
  presets?: readonly string[];
  /**
   * Composed mode: the host places the part components, so the primitive
   * describes the reference's inline structure with no trigger and no panel.
   * Left false, the trigger row and the portalled panel are the shape.
   */
  parts?: boolean;
  /** Reports the colour a gesture produced, as a normalized hex string. */
  onChange?: (value: string) => void;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: (value: string) => void;
  /**
   * Adapter-owned pad session starter. The slot's pointerdown passes the
   * opaque input, the pad's selector, and the commit sink; the adapter
   * resolves the element, measures its box, owns capture and the document
   * listeners, and reports each position as fractions of the box.
   */
  startPadSession?: (
    input: unknown,
    padSelector: string,
    emit: (point: PrimitiveColorPickerPadPoint) => void,
  ) => void;
};

export type PrimitiveColorPickerState = {
  /** The colour in effect, as a normalized hex string. */
  value: string;
  /** HSV alongside the hex: hue is not recoverable from a hex. */
  hsv: Hsv;
  open: boolean;
};

export type PrimitiveColorPickerApi = {
  /** The colour in effect, as a normalized hex string. */
  value(): string;
  getHsv(): Hsv;
  open(): void;
  close(): void;
  toggle(): void;
  isOpen(): boolean;
  /** Commits an HSV colour, reporting the hex it produced. */
  commit(next: Hsv): void;
  /** Writes one rgb channel of the current colour, keeping the others whole. */
  setChannel(channel: PrimitiveColorPickerChannel, value: number): void;
  /**
   * Applies one position on the saturation/brightness square, each axis a
   * fraction of the pad's box. The adapter measures; the primitive maps.
   */
  applySquarePoint(point: PrimitiveColorPickerPadPoint): void;
  /** Applies one position on the hue track. */
  applyHuePoint(point: PrimitiveColorPickerPadPoint): void;
  /** Applies one position on the alpha track. */
  applyAlphaPoint(point: PrimitiveColorPickerPadPoint): void;
};

/** A position inside a pad, each axis a fraction of the pad's box. The adapter
 * measures the box and computes the fractions; the primitive never sees the
 * element. */
export interface PrimitiveColorPickerPadPoint {
  readonly x: number;
  readonly y: number;
}

/** The percentage a 0..1 fraction is written as in the markup. */
function percentageOf(value: number): number {
  return Math.round(value * 100);
}

/** A fraction of a maximum, to two decimals, as the slider parts report it. */
function shareOf(value: number, max: number): number {
  return max === 0 ? 0 : Math.round((value / max) * 10000) / 100;
}

export const colorPickerPrimitive = definePrimitive<
  PrimitiveColorPickerOptions,
  PrimitiveColorPickerState,
  PrimitiveColorPickerApi
>({
  name: "color-picker",
  defaults: {
    defaultValue: "#000000",
    format: "hex",
    disabled: false,
    label: "",
    presets: [],
    parts: false,
  },
  options: {
    value: "string",
    defaultValue: "string",
    format: "string",
    disabled: "boolean",
    label: "string",
    presets: "list",
    parts: "boolean",
    onChange: "callback",
    onValueChange: "callback",
    startPadSession: "callback",
  },
  aliasedAs: { onChange: ["onValueChange"] },
  state: (options) => {
    const initial =
      parseColor(options.value ?? "") ??
      parseColor(options.defaultValue ?? "") ??
      "#000000";
    return { value: initial, hsv: hsvOf(initial), open: false };
  },
  sync: (options, state) => {
    const partial: Partial<PrimitiveColorPickerState> = {};
    // The host's value is the source of truth whenever it is present: copying
    // it into the state keeps the HSV (and therefore the hue) derived from the
    // colour the trigger shows.
    if (options.value !== undefined) {
      const parsed = parseColor(options.value);
      if (parsed !== undefined && parsed !== state.value) {
        partial.value = parsed;
        partial.hsv = hsvOf(parsed);
      }
    }
    // A veto closes an open panel and stops it reopening.
    if (options.disabled === true && state.open) {
      partial.open = false;
    }
    return Object.keys(partial).length === 0 ? undefined : partial;
  },
  api: ({ get, set, options, emit }) => {
    const isEnabled = (): boolean => options().disabled !== true;

    const isOpen = (): boolean => isEnabled() && get().open;

    const commit = (next: Hsv): void => {
      if (!isEnabled()) {
        return;
      }
      const hex = hsvToHexOf(next);
      // The hue can change while the hex does not (End at 360 is the same colour
      // as 0); the HSV is kept either way, and only a real colour change reports.
      const changed = hex !== get().value;
      set(changed ? { hsv: next, value: hex } : { hsv: next });
      if (changed) {
        emit("onChange", hex);
      }
    };

    const applySquarePoint = (point: PrimitiveColorPickerPadPoint): void => {
      if (!isEnabled()) {
        return;
      }
      const current = get().hsv;
      commit({
        h: current.h,
        s: roundNumber(clampNumber(point.x, 0, 1), 2),
        v: roundNumber(clampNumber(1 - point.y, 0, 1), 2),
        a: current.a,
      });
    };
    const applyHuePoint = (point: PrimitiveColorPickerPadPoint): void => {
      if (!isEnabled()) {
        return;
      }
      const current = get().hsv;
      const value = Math.round(clampNumber(point.x, 0, 1) * 360);
      commit({ h: value === 360 ? 0 : value, s: current.s, v: current.v, a: current.a });
    };
    // Alpha is its own pad rather than a mode of the hue pad: the value it
    // carries is in a different range (0..1 against 0..360) and commits a
    // different field.
    const applyAlphaPoint = (point: PrimitiveColorPickerPadPoint): void => {
      if (!isEnabled()) {
        return;
      }
      const current = get().hsv;
      commit({
        h: current.h,
        s: current.s,
        v: current.v,
        a: roundNumber(clampNumber(point.x, 0, 1), 2),
      });
    };

    return {
      value() {
        return get().value;
      },
      getHsv() {
        return get().hsv;
      },
      open() {
        if (!isEnabled()) {
          return;
        }
        set({ open: true });
      },
      close() {
        set({ open: false });
      },
      toggle() {
        if (!isEnabled()) {
          return;
        }
        set({ open: !get().open });
      },
      isOpen,
      commit,
      setChannel(channel, value) {
        if (!Number.isFinite(value)) {
          return;
        }
        const rgba = hexToRgb(get().value);
        const byte = Math.round(clampNumber(value, 0, 255));
        commit(
          hsvOf(
            rgbToHex({
              r: channel === "red" ? byte : rgba.r,
              g: channel === "green" ? byte : rgba.g,
              b: channel === "blue" ? byte : rgba.b,
              a: rgba.a,
            }),
          ),
        );
      },
      applySquarePoint,
      applyHuePoint,
      applyAlphaPoint,
    };
  },
  slots: (state, options) => {
    const hex = state.value;
    const current = state.hsv;
    const disabled = options.disabled === true;
    const open = !disabled && state.open;
    const composed = options.parts === true;
    const format = options.format ?? "hex";
    const presets = options.presets ?? [];
    const name = (options.label ?? "") === "" ? "Color" : (options.label as string);
    // The hue that is on screen, which can differ from the hex's own hue when
    // the colour is desaturated: keeping it here is why the slider does not jump.
    const pickerColor = hsvToHexOf(current);
    const fieldText = formatColor(hex, format);
    const rgba = hexToRgb(hex);

    /** A style declaration only the composed form writes. */
    const inline = (declarations: string): string | undefined =>
      composed ? declarations : undefined;

    const hueDegrees = Math.round(current.h);
    const areaGradient =
      "linear-gradient(to top, #000, transparent), " +
      `linear-gradient(to right, #fff, hsl(${String(hueDegrees)} 100% 50%))`;
    const hueStops = Array.from(
      { length: 13 },
      (_, at) => `hsl(${String(Math.round((360 * at) / 12))} 100% 50%)`,
    ).join(", ");
    const sliderGradient = `linear-gradient(to right, ${hueStops})`;
    const sliderThumbOffset = `${String(shareOf(current.h, 360))}%`;
    const alphaPercent = `${String(shareOf(current.a * 100, 100))}%`;

    /** The area's key contract: arrows adjust by one, Shift by ten. */
    const areaKeydown = (
      event: unknown,
      commit: (next: Hsv) => void,
      read: () => Hsv,
      blocked: boolean,
    ): void => {
      const stroke = inputKeyStroke(event);
      if (blocked || stroke === undefined) {
        return;
      }
      const step = stroke.shiftKey ? SQUARE_STEP * LARGE_MULTIPLIER : SQUARE_STEP;
      const base = read();
      let s = base.s;
      let v = base.v;
      if (stroke.key === "ArrowLeft") {
        s -= step;
      } else if (stroke.key === "ArrowRight") {
        s += step;
      } else if (stroke.key === "ArrowUp") {
        v += step;
      } else if (stroke.key === "ArrowDown") {
        v -= step;
      } else {
        return;
      }
      preventInputDefault(event);
      commit({
        h: base.h,
        s: roundNumber(clampNumber(s, 0, 1), 2),
        v: roundNumber(clampNumber(v, 0, 1), 2),
        a: base.a,
      });
    };

    return {
      // The picker's own box: a group in the composed form (the parts are its
      // body), the convenience wrapper's root otherwise.
      root: {
        tag: "div",
        ...(composed ? { role: "group" } : {}),
        bind: bindColorPickerSurface,
        selects: (currentState, opts) => [
          currentState.open && opts.disabled !== true,
          opts.disabled === true,
          opts.parts === true,
          currentState.value,
          opts.format ?? "hex",
          opts.label,
        ],
        state: () => ({
          open,
          disabled,
          composed,
          value: hex,
          color: hex,
          hsv: current,
          format,
          state: open ? "open" : "closed",
        }),
        attrs: (): Record<string, AttrValue> =>
          composed
            ? {
                role: "group",
                // The group is named when the host named the picker: a composed
                // picker has no trigger to carry the label, so it lands here.
                "aria-label": (options.label ?? "") === "" ? undefined : options.label,
                "data-slot": "color-picker",
                "data-disabled": disabled ? "" : undefined,
                "data-format": format,
                "data-color": hex,
              }
            : {
                "data-slot": "color-picker",
                "data-state": open ? "open" : "closed",
                "data-disabled": disabled ? "" : undefined,
                "data-format": format,
                "data-color": hex,
              },
      },
      // The reference's row slot: swatch, then the formatted value, so a
      // convenience picker still reads as one line.
      row: {
        tag: "div",
        when: () => !composed,
        attrs: (): Record<string, AttrValue> => ({ "data-slot": "row" }),
      },
      trigger: {
        tag: "button",
        when: () => !composed,
        state: () => ({ open, disabled }),
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          "data-trigger": "",
          "data-slot": "popover-trigger",
          "aria-haspopup": "dialog",
          "aria-expanded": open ? "true" : "false",
          "aria-label": name,
          "aria-disabled": disabled ? "true" : undefined,
          disabled: disabled ? true : undefined,
          "data-disabled": disabled ? "" : undefined,
        }),
        bind: bindAnchoredTrigger,
        on: (_state, _options, ctx) => ({
          click: () => {
            ctx.api.toggle();
          },
          keydown: (event) => {
            const stroke = inputKeyStroke(event);
            if (stroke === undefined || options.disabled === true) {
              return;
            }
            if (stroke.key === "ArrowDown" || stroke.key === "Enter") {
              preventInputDefault(event);
              ctx.api.open();
            }
          },
        }),
      },
      // The trigger holds the swatch and nothing else: the reference clamps it
      // to the swatch's square, so the formatted value lives beside it.
      "trigger-swatch": {
        tag: "span",
        when: () => !composed,
        attrs: (): Record<string, AttrValue> => ({
          "data-swatch": "",
          "data-part": "swatch",
          "data-slot": "color-picker-swatch",
          "aria-hidden": "true",
          style: `background-color: ${hex};`,
        }),
      },
      value: {
        tag: "span",
        when: () => !composed,
        state: () => ({ text: fieldText, value: hex }),
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "color-picker-value",
          "data-value": hex,
        }),
      },
      panel: {
        tag: "div",
        role: "dialog",
        portal: true,
        when: () => !composed,
        selects: (currentState, opts) => [
          opts.parts !== true && currentState.open && opts.disabled !== true,
          opts.label,
        ],
        state: () => ({ open, showing: open }),
        attrs: (): Record<string, AttrValue> => ({
          role: "dialog",
          "data-slot": "popover-content",
          "aria-label": `${name} picker`,
          "data-state": open ? "open" : "closed",
          hidden: open ? undefined : true,
          tabindex: -1,
        }),
        bind: (el, ctx) =>
          bindAnchoredPanel(el, ctx, {
            placement: "bottom-start",
            focusOnOpen: true,
            dismiss: () => {
              ctx.api.close();
              return true;
            },
          }),
      },
      // The panel's closing slot: it renders in both states, and it is where a
      // composed host's parts go when the whole component's panel is used.
      "panel-content": {
        tag: "div",
        when: () => !composed,
        attrs: (): Record<string, AttrValue> => ({ "data-slot": "panel-content" }),
      },
      area: {
        tag: "div",
        role: "slider",
        selects: (currentState, opts) => [
          currentState.hsv.s,
          currentState.hsv.v,
          currentState.hsv.h,
          opts.disabled === true,
        ],
        state: () => ({
          value: hex,
          hsv: current,
          saturation: percentageOf(current.s),
          brightness: percentageOf(current.v),
          disabled,
        }),
        attrs: (): Record<string, AttrValue> => ({
          role: "slider",
          tabindex: disabled ? undefined : 0,
          "aria-label": "Saturation and brightness",
          "aria-valuemin": 0,
          "aria-valuemax": 100,
          "aria-valuenow": percentageOf(current.s),
          "aria-valuetext": `Saturation ${String(percentageOf(current.s))}%, brightness ${String(percentageOf(current.v))}%`,
          "aria-disabled": disabled ? "true" : undefined,
          "data-square": "",
          "data-part": "area",
          "data-slot": "color-picker-area",
          "data-saturation": percentageOf(current.s),
          "data-brightness": percentageOf(current.v),
          style: `position: relative; --color-area-background: ${areaGradient};`,
        }),
        on: (_state, _options, ctx) => ({
          keydown: (event) => {
            areaKeydown(event, ctx.api.commit, ctx.api.getHsv, options.disabled === true);
          },
          pointerdown: (event) => {
            if (inputPointer(event) === undefined || options.disabled === true) {
              return;
            }
            colorPickerPadSessionProbe(options, event, "[data-square]", ctx.api.applySquarePoint);
          },
        }),
        bind: bindColorPickerSurface,
      },
      "area-thumb": {
        tag: "span",
        state: () => ({
          saturation: percentageOf(current.s),
          brightness: percentageOf(current.v),
        }),
        attrs: (): Record<string, AttrValue> => ({
          "aria-hidden": "true",
          "data-part": "area-thumb",
          "data-slot": "color-picker-area-thumb",
          "data-saturation": percentageOf(current.s),
          "data-brightness": percentageOf(current.v),
          style: `position: absolute; left: ${String(percentageOf(current.s))}%; top: ${String(percentageOf(1 - current.v))}%; --color-picker-color: ${pickerColor};`,
        }),
      },
      // A canvas for channels no gradient can draw. The kit paints its own area
      // with CSS, so it stays transparent; it exists for a host layering its own
      // painter, and it never takes the pointer.
      "area-canvas": {
        tag: "canvas",
        when: () => composed,
        attrs: (): Record<string, AttrValue> => ({
          "aria-hidden": "true",
          "data-part": "area-canvas",
          "data-slot": "color-picker-area-canvas",
          style: inline("position: absolute; inset: 0; pointer-events: none;"),
        }),
      },
      slider: {
        tag: "div",
        role: "slider",
        selects: (currentState, opts) => [
          Math.round(currentState.hsv.h),
          opts.disabled === true,
        ],
        state: () => ({ value: Math.round(current.h), disabled }),
        attrs: (): Record<string, AttrValue> => ({
          role: "slider",
          tabindex: disabled ? undefined : 0,
          "aria-label": "Hue",
          "aria-orientation": "horizontal",
          "aria-valuemin": 0,
          "aria-valuemax": 360,
          "aria-valuenow": Math.round(current.h),
          "aria-valuetext": `Hue ${String(Math.round(current.h))} degrees`,
          "aria-disabled": disabled ? "true" : undefined,
          "data-hue": "",
          "data-part": "slider",
          "data-slot": "color-picker-slider",
          "data-channel": "hue",
          "data-percent": shareOf(current.h, 360),
          style: `position: relative; --color-slider-background: ${sliderGradient}; --color-slider-thumb-position: ${sliderThumbOffset};`,
        }),
        on: (_state, _options, ctx) => ({
          keydown: (event) => {
            const stroke = inputKeyStroke(event);
            if (options.disabled === true || stroke === undefined) {
              return;
            }
            const step = stroke.shiftKey ? HUE_STEP * LARGE_MULTIPLIER : HUE_STEP;
            const base = ctx.api.getHsv();
            let hue = base.h;
            if (stroke.key === "ArrowLeft" || stroke.key === "ArrowDown") {
              hue -= step;
            } else if (stroke.key === "ArrowRight" || stroke.key === "ArrowUp") {
              hue += step;
            } else if (stroke.key === "Home") {
              hue = 0;
            } else if (stroke.key === "End") {
              // 360 is the far end of the slider and the same colour as 0;
              // keeping the number the user asked for is what the thumb shows.
              hue = 360;
            } else {
              return;
            }
            preventInputDefault(event);
            ctx.api.commit({
              h: stroke.key === "End" ? 360 : ((hue % 360) + 360) % 360,
              s: base.s,
              v: base.v,
              a: base.a,
            });
          },
          pointerdown: (event) => {
            if (inputPointer(event) === undefined || options.disabled === true) {
              return;
            }
            colorPickerPadSessionProbe(options, event, "[data-hue]", ctx.api.applyHuePoint);
          },
        }),
        bind: bindColorPickerSurface,
      },
      "slider-thumb": {
        tag: "span",
        attrs: (): Record<string, AttrValue> => ({
          "aria-hidden": "true",
          "data-part": "slider-thumb",
          "data-slot": "color-picker-slider-thumb",
          "data-channel": "hue",
          "data-percent": shareOf(current.h, 360),
          style: `position: absolute; left: ${String(shareOf(current.h, 360))}%; top: 50%; --color-picker-color: ${pickerColor};`,
        }),
      },
      // The alpha track is the composed form's: the convenience panel keeps one
      // hue track and a hex field, whose eight-digit form is how opacity is set.
      "alpha-slider": {
        tag: "div",
        role: "slider",
        when: () => composed,
        selects: (currentState, opts) => [
          opts.parts === true,
          Math.round(currentState.hsv.a * 100),
          opts.disabled === true,
          currentState.value,
        ],
        state: () => ({ value: Math.round(current.a * 100), disabled }),
        attrs: (): Record<string, AttrValue> => ({
          role: "slider",
          tabindex: disabled ? undefined : 0,
          "aria-label": "Alpha",
          "aria-orientation": "horizontal",
          "aria-valuemin": 0,
          "aria-valuemax": 100,
          "aria-valuenow": Math.round(current.a * 100),
          "aria-valuetext": `${String(Math.round(current.a * 100))}% opaque`,
          "aria-disabled": disabled ? "true" : undefined,
          "data-alpha": "",
          "data-part": "alpha-slider",
          "data-slot": "color-picker-slider",
          "data-channel": "alpha",
          "data-percent": shareOf(current.a, 1),
          style: `position: relative; --color-slider-background: linear-gradient(to right, transparent, ${pickerColor}); --color-slider-thumb-position: ${alphaPercent};`,
        }),
        on: (_state, _options, ctx) => ({
          keydown: (event) => {
            const stroke = inputKeyStroke(event);
            if (options.disabled === true || stroke === undefined) {
              return;
            }
            // One percent per press, ten with Shift, the hue track's scale.
            const step = (stroke.shiftKey ? 10 : 1) / 100;
            const base = ctx.api.getHsv();
            let alpha = base.a;
            if (stroke.key === "ArrowLeft" || stroke.key === "ArrowDown") {
              alpha -= step;
            } else if (stroke.key === "ArrowRight" || stroke.key === "ArrowUp") {
              alpha += step;
            } else if (stroke.key === "Home") {
              alpha = 0;
            } else if (stroke.key === "End") {
              alpha = 1;
            } else {
              return;
            }
            preventInputDefault(event);
            ctx.api.commit({
              h: base.h,
              s: base.s,
              v: base.v,
              a: roundNumber(clampNumber(alpha, 0, 1), 2),
            });
          },
          pointerdown: (event) => {
            if (inputPointer(event) === undefined || options.disabled === true) {
              return;
            }
            colorPickerPadSessionProbe(options, event, "[data-alpha]", ctx.api.applyAlphaPoint);
          },
        }),
        bind: bindColorPickerSurface,
      },
      "alpha-slider-thumb": {
        tag: "span",
        when: () => composed,
        attrs: (): Record<string, AttrValue> => ({
          "aria-hidden": "true",
          // Both tracks share a data-slot (the stylesheets paint them alike) and
          // are told apart by data-part: an adapter cannot otherwise name the
          // second of two same-named siblings.
          "data-part": "alpha-slider-thumb",
          "data-slot": "color-picker-slider-thumb",
          "data-channel": "alpha",
          "data-percent": shareOf(current.a, 1),
          style: `position: absolute; left: ${alphaPercent}; top: 50%; --color-picker-color: ${pickerColor};`,
        }),
      },
      // The text field, written in whatever format the picker is set to. The
      // parser reads all four formats, so the field can accept the one it prints.
      input: {
        tag: "input",
        state: () => ({ text: fieldText, value: hex, format }),
        attrs: (): Record<string, AttrValue> => ({
          type: "text",
          "aria-label": format === "hex" ? "Hex color value" : `${format} color value`,
          "data-hex": format === "hex" ? "" : undefined,
          "data-format": format,
          "data-part": "input",
          "data-slot": "color-picker-input",
          value: fieldText,
          disabled: disabled ? true : undefined,
          spellcheck: "false",
          autocomplete: "off",
        }),
        on: (_state, _options, ctx) => ({
          input: (event) => {
            const value = inputValue(event);
            if (value === undefined || options.disabled === true) {
              return;
            }
            const parsed = parseColor(value);
            if (parsed !== undefined) {
              ctx.api.commit(hsvOf(parsed));
            }
          },
        }),
      },
      // The colour itself, as an element a host can place. The whole component
      // keeps it inside the trigger, so the standalone one is composed-only.
      swatch: {
        tag: "span",
        role: "img",
        when: () => composed,
        selects: (currentState, opts) => [opts.parts === true, currentState.value],
        attrs: (): Record<string, AttrValue> => ({
          role: "img",
          "aria-label": `Color ${hex}`,
          "data-swatch": "",
          "data-part": "swatch",
          "data-slot": "color-picker-swatch",
          style: inline(`background-color: ${hex}`),
        }),
      },
      // The eyedropper: a button that reads one pixel from the screen. Where the
      // API is missing the button is disabled and says why in its title, which
      // is the honest answer — hiding it would shift a host's layout between
      // browsers.
      "eye-dropper": {
        tag: "button",
        when: () => composed,
        state: () => ({ supported: hasEyeDropper(), disabled }),
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          "aria-label": "Pick a color from the screen",
          title: hasEyeDropper()
            ? "Pick a color from the screen"
            : "Not supported by this browser",
          "data-part": "eye-dropper",
          "data-slot": "color-picker-eye-dropper",
          disabled: disabled || !hasEyeDropper() ? true : undefined,
          "data-disabled": disabled ? "" : undefined,
        }),
        on: (_state, _options, ctx) => ({
          click: () => {
            if (options.disabled === true || !hasEyeDropper()) {
              return;
            }
            const picked = pickFromScreen();
            if (picked === undefined) {
              return;
            }
            void picked.then(
              (pickedHex) => {
                const parsed = parseColor(pickedHex);
                if (parsed !== undefined) {
                  ctx.api.commit(hsvOf(parsed));
                }
              },
              () => {
                // Escape aborts the platform picker; there is nothing to report
                // and nothing to undo.
              },
            );
          },
        }),
      },
      // The presets sit in one group: it carries the name, while each button is
      // a swatch item.
      swatches: {
        tag: "div",
        role: "group",
        when: () => presets.length > 0,
        selects: (_currentState, opts) => [
          (opts.presets ?? []).length > 0,
          opts.disabled === true,
        ],
        attrs: (): Record<string, AttrValue> => ({
          // A group, not a listbox: the items are buttons, and a listbox whose
          // children are not options is the wrong role.
          role: "group",
          "aria-label": "Presets",
          "data-part": "swatches",
          "data-slot": "color-picker-swatches",
          "data-disabled": disabled ? "" : undefined,
        }),
      },
      "swatch-item": {
        tag: "button",
        when: (_state, _options, address) => {
          const index = address.index ?? -1;
          return index >= 0 && index < presets.length;
        },
        state: (_state, _options, address) => {
          const preset = presets[address.index ?? -1];
          return {
            value: preset ?? "",
            selected:
              preset !== undefined && pickerColor.toLowerCase() === preset.toLowerCase(),
          };
        },
        attrs: (_state, _options, address): Record<string, AttrValue> => {
          const preset = presets[address.index ?? -1] ?? "";
          return {
            type: "button",
            "data-preset": preset,
            "data-slot": "color-picker-swatch-item",
            "data-part": "swatch-item",
            // A swatch is a colour chip, and a chip with no background is a
            // blank square. `data-selected` is what the stylesheet's selected
            // ring keys on.
            style: `background-color: ${preset};`,
            "data-selected":
              pickerColor.toLowerCase() === preset.toLowerCase() ? "" : undefined,
            "aria-label": `Use ${preset}`,
            disabled: disabled ? true : undefined,
          };
        },
        on: (_state, _options, ctx, address) => ({
          click: () => {
            const preset = presets[address.index ?? -1];
            if (preset === undefined) {
              return;
            }
            const parsed = parseColor(preset);
            if (parsed !== undefined) {
              ctx.api.commit(hsvOf(parsed));
            }
          },
        }),
      },
      // The per-channel inputs: one number input per rgb channel, in the units
      // people read them in. They belong to the composed form, where the host
      // decides which channels it shows.
      "channel-input": {
        tag: "input",
        when: (_state, _options, address) => {
          const index = address.index ?? -1;
          return composed && index >= 0 && index < CHANNEL_INPUTS.length;
        },
        state: (_state, _options, address) => {
          const channel = CHANNEL_INPUTS[address.index ?? -1];
          return {
            channel: channel?.[0] ?? "",
            value: channel === undefined ? 0 : Math.round(channel[2](rgba)),
          };
        },
        attrs: (_state, _options, address): Record<string, AttrValue> => {
          const channel = CHANNEL_INPUTS[address.index ?? -1];
          if (channel === undefined) {
            return {};
          }
          return {
            type: "number",
            inputmode: "decimal",
            min: 0,
            max: 255,
            step: 1,
            value: Math.round(channel[2](rgba)),
            "aria-label": channel[1],
            "data-channel": channel[0],
            "data-part": "channel-input",
            "data-slot": "color-picker-channel-input",
            disabled: disabled ? true : undefined,
          };
        },
        on: (_state, _options, ctx, address) => ({
          input: (event) => {
            const channel = CHANNEL_INPUTS[address.index ?? -1];
            const target = (event as { target?: unknown } | null)?.target;
            const numeric = (target as { valueAsNumber?: unknown } | null)?.valueAsNumber;
            if (channel === undefined || typeof numeric !== "number") {
              return;
            }
            ctx.api.setChannel(channel[0], numeric);
          },
        }),
      },
      // The panel's own read-out of the colour being edited: the same variable
      // the swatches use, so a stylesheet paints the current colour.
      preview: {
        tag: "span",
        when: () => !composed,
        attrs: (): Record<string, AttrValue> => ({
          "data-preview": "",
          "aria-hidden": "true",
          style: `background-color: ${hex}; --color-picker-color: ${pickerColor};`,
        }),
      },
    };
  },
  agent: {
    slot: ["root", "trigger", "panel"],
    actions: ["open", "close", "toggle", "setChannel"],
  },
});

/** The hex a HSV names, through the foundation's conversion. */
function hsvToHexOf(hsv: Hsv): string {
  return rgbToHex(hsvToRgb(hsv));
}
