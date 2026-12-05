// A colour picker, on the headless kernel: the colour, the open panel and every
// interactive part's contract, with no element of its own.
//
// The maths lives in ../foundation/color (formats, conversions, contrast) and is
// imported, not copied. What is here is the input geometry — a point in this
// widget's square or strip — and the markup contract of the twelve parts, so
// React and Solid can render the same picker with the same attributes,
// listeners and state.
//
// The parts come in two shapes, and one option switches between them:
//
// - Whole (the default): the trigger row and the portalled panel. The panel
//   holds the square, the hue track, the hex field, the presets and the preview.
// - Composed (`parts: true`): the host owns every element, so the primitive
//   describes the inline structure instead — the square, both
//   tracks, the hex field, the swatch, the eyedropper, the presets and the rgb
//   channel inputs — with no trigger and no panel. The React and Solid
//   composition roots set the flag; a host writing its own adapter sets it too.
//
// The kernel owns the state and the listeners. The adapter owns the element, the
// portal, the dismissals, the positioning and the focus hand-in, because a
// DOM-free kernel cannot. `api.pressSquare`
// / `pressHue` / `pressAlpha` are the pad doors the adapter's pointer listener
// calls; they drive ../interactions/createArea, which is DOM-free until a press.
//
// The pads are created per instance and released by `api.dispose()`. The adapter
// calls it when it unmounts (the kernel has no instance-level lifecycle hook),
// so a document-level pointer session never outlives its picker.
//
// @stable

import {
  bindColorPickerSurface,
  colorPickerPadSessionProbe,
} from "../bindings/media-range-behavior";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import { clampNumber, roundNumber } from "../foundation/number";
import {
  describeColor,
  formatColor,
  hexToRgb,
  hsvToRgb,
  parseColor,
  rgbToHex,
  rgbToHsv,
} from "../foundation/color";
import type { ColorFormat, Hsv, Rgba } from "../foundation/color";
import { createDetails, resolveSource } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";
import { formValueCarrier } from "../foundation/forms";
import { bindFormCarrier } from "../bindings/form-carrier";
import { bindRovingGroup } from "../bindings/roving-dom";
import { inputKeyStroke, inputPointer, inputValue, preventInputDefault } from "../kernel/input";
import { bindAnchoredPanel, bindAnchoredTrigger } from "../bindings/anchored-panel";

/** The two states of the panel. */
export type PrimitiveColorPickerStateName = "closed" | "open";

/** The channels the composed picker offers as number inputs, in display order,
 * with each one's reader, its top of range and the units it reads in. */
const CHANNEL_INPUTS = [
  ["red", "Red", (rgba: Rgba): number => rgba.r, 255],
  ["green", "Green", (rgba: Rgba): number => rgba.g, 255],
  ["blue", "Blue", (rgba: Rgba): number => rgba.b, 255],
  ["alpha", "Alpha", (rgba: Rgba): number => rgba.a * 100, 100],
] as const;

export type PrimitiveColorPickerChannel = (typeof CHANNEL_INPUTS)[number][0];

/** Why the colour changed. */
export type PrimitiveColorPickerChangeReason =
  | "track-press"
  | "drag"
  | "step-key"
  | "input-commit"
  | "item-press"
  | "channel-input"
  | "eye-drop"
  | "reset"
  | "imperative";

/** What a change or a commit reports after the colour. */
export type PrimitiveColorPickerChangeDetails =
  ChangeDetails<PrimitiveColorPickerChangeReason>;

/** Where a pad gesture is: its press, one of its moves, or its release. */
export type PrimitiveColorPickerPadPhase = "press" | "move" | "end" | "cancel";

const SQUARE_STEP = 0.01;
const HUE_STEP = 1;
const LARGE_MULTIPLIER = 10;

/** How far each key moves the swatch list's tab stop. */
const PRESET_KEYS: Readonly<Record<string, number | "first" | "last">> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
  Home: "first",
  End: "last",
};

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
  /** Form field name; with one, a hidden input carries the colour. */
  name?: string;
  /**
   * Composed mode: the host places the part components, so the primitive
   * describes the inline structure with no trigger and no panel.
   * Left false, the trigger row and the portalled panel are the shape.
   */
  parts?: boolean;
  /** Reports the colour a gesture produced, as a normalized hex string. */
  onChange?: (value: string, details: PrimitiveColorPickerChangeDetails) => void;
  /** Reports the colour once the gesture that changed it has ended. */
  onCommit?: (value: string, details: PrimitiveColorPickerChangeDetails) => void;
  /**
   * Adapter-owned pad session starter. The slot's pointerdown passes the
   * opaque input, the pad's selector, and the commit sink; the adapter
   * resolves the element, measures its box, owns capture and the document
   * listeners, and reports each position as fractions of the box.
   */
  startPadSession?: (
    input: unknown,
    padSelector: string,
    emit: (point: PrimitiveColorPickerPadPoint, phase: PrimitiveColorPickerPadPhase) => void,
  ) => void;
};

export type PrimitiveColorPickerState = {
  /** The colour in effect, as a normalized hex string. */
  value: string;
  /** HSV alongside the hex: hue is not recoverable from a hex. */
  hsv: Hsv;
  open: boolean;
  /** The colour a form reset returns to. */
  initial: string;
  /** The preset that holds the swatch list's tab stop. */
  presetFocus: number;
  /** Bumped whenever focus has to move to `presetFocus`. */
  presetFocusRequest: number;
  /** What the text field is showing while it is being typed into; absent when
   * it shows the colour in effect. */
  text: string | undefined;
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
  commit(next: Hsv, reason?: PrimitiveColorPickerChangeReason, event?: unknown): void;
  /** Returns to the colour a form reset asks for. */
  reset(): void;
  /** Holds what is being typed into the text field, before it names a colour. */
  setText(text: string): void;
  /** Reads what the text field holds; text that names no colour goes back. */
  settleText(text: string, event?: unknown): void;
  /** Writes one channel of the current colour, keeping the others whole. */
  setChannel(channel: PrimitiveColorPickerChannel, value: number, event?: unknown): void;
  /** The preset that holds the swatch list's tab stop. */
  focusedPreset(): number;
  /** Moves the swatch list's tab stop by `delta`, or to an end. */
  movePreset(delta: number | "first" | "last"): void;
  /** Picks the preset at `index`. */
  choosePreset(index: number, event?: unknown): void;
  /**
   * Applies one position on the saturation/brightness square, each axis a
   * fraction of the pad's box. The adapter measures; the primitive maps.
   */
  applySquarePoint(point: PrimitiveColorPickerPadPoint, phase?: PrimitiveColorPickerPadPhase): void;
  /** Applies one position on the hue track. */
  applyHuePoint(point: PrimitiveColorPickerPadPoint, phase?: PrimitiveColorPickerPadPhase): void;
  /** Applies one position on the alpha track. */
  applyAlphaPoint(point: PrimitiveColorPickerPadPoint, phase?: PrimitiveColorPickerPadPhase): void;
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
    name: "",
    parts: false,
  },
  options: {
    value: "string",
    defaultValue: "string",
    format: "string",
    disabled: "boolean",
    label: "string",
    presets: "list",
    name: "string",
    parts: "boolean",
    onChange: "callback",
    onCommit: "callback",
    startPadSession: "callback",
  },
  state: (options) => {
    const start = parseColor(options.defaultValue ?? "") ?? "#000000";
    const initial = parseColor(options.value ?? "") ?? start;
    return {
      value: initial,
      hsv: hsvOf(initial),
      open: false,
      initial: start,
      presetFocus: 0,
      presetFocusRequest: 0,
      text: undefined,
    };
  },
  sync: (options, state) => {
    const partial: Partial<PrimitiveColorPickerState> = {};
    // Like `defaultChecked`, a new default changes what a reset returns to.
    const start = parseColor(options.defaultValue ?? "") ?? "#000000";
    if (start !== state.initial) {
      partial.initial = start;
    }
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

    /** The colour the running pad gesture started from, and why it last changed. */
    let gesture:
      | { readonly start: string; reason: PrimitiveColorPickerChangeReason; event: unknown }
      | undefined;

    /** Reports the colour once, unless the host refuses it. */
    const change = (
      next: Hsv,
      reason: PrimitiveColorPickerChangeReason,
      event: unknown,
    ): boolean => {
      const hex = hsvToHexOf(next);
      // The hue can change while the hex does not (End at 360 is the same colour
      // as 0); the HSV is kept either way, and only a real colour change reports.
      if (hex === get().value) {
        set({ hsv: next, text: undefined });
        return false;
      }
      const details = createDetails<PrimitiveColorPickerChangeReason>({
        reason,
        ...(event === undefined ? {} : { event }),
      });
      emit("onChange", hex, details);
      if (details.canceled) {
        return false;
      }
      set({ hsv: next, value: hex, text: undefined });
      return true;
    };

    /** Reports the colour a finished gesture settled on. */
    const settle = (
      start: string,
      reason: PrimitiveColorPickerChangeReason,
      event: unknown,
    ): void => {
      if (start === get().value) {
        return;
      }
      emit("onCommit", get().value, {
        reason,
        ...(event === undefined ? {} : { event }),
        source: resolveSource(event),
        cancel: () => {},
        canceled: false,
      });
    };

    /** One step of a gesture that both changes and settles at once. */
    const commit = (
      next: Hsv,
      reason: PrimitiveColorPickerChangeReason = "imperative",
      event?: unknown,
    ): void => {
      if (!isEnabled()) {
        return;
      }
      const start = get().value;
      if (change(next, reason, event)) {
        settle(start, reason, event);
      }
    };

    /** Runs one pad position through `place`, keeping the gesture's bookkeeping. */
    const pad = (
      phase: PrimitiveColorPickerPadPhase,
      place: (current: Hsv) => Hsv,
      event?: unknown,
    ): void => {
      if (!isEnabled()) {
        return;
      }
      if (phase === "cancel") {
        gesture = undefined;
        return;
      }
      if (phase === "press") {
        gesture = { start: get().value, reason: "track-press", event };
      }
      const running = gesture;
      // A press is a press until a move turns the gesture into a drag; the
      // release carries whichever of the two the gesture ended as.
      const reason: PrimitiveColorPickerChangeReason =
        phase === "move" ? "drag" : (running?.reason ?? "track-press");
      if (change(place(get().hsv), reason, event) && running !== undefined) {
        running.reason = reason;
      }
      if (phase === "end" && running !== undefined) {
        gesture = undefined;
        settle(running.start, running.reason, event);
      }
    };

    const applySquarePoint = (
      point: PrimitiveColorPickerPadPoint,
      phase: PrimitiveColorPickerPadPhase = "press",
    ): void => {
      pad(phase, (current) => ({
        h: current.h,
        s: roundNumber(clampNumber(point.x, 0, 1), 2),
        v: roundNumber(clampNumber(1 - point.y, 0, 1), 2),
        a: current.a,
      }));
    };
    const applyHuePoint = (
      point: PrimitiveColorPickerPadPoint,
      phase: PrimitiveColorPickerPadPhase = "press",
    ): void => {
      pad(phase, (current) => {
        const value = Math.round(clampNumber(point.x, 0, 1) * 360);
        return { h: value === 360 ? 0 : value, s: current.s, v: current.v, a: current.a };
      });
    };
    // Alpha is its own pad rather than a mode of the hue pad: the value it
    // carries is in a different range (0..1 against 0..360) and commits a
    // different field.
    const applyAlphaPoint = (
      point: PrimitiveColorPickerPadPoint,
      phase: PrimitiveColorPickerPadPhase = "press",
    ): void => {
      pad(phase, (current) => ({
        h: current.h,
        s: current.s,
        v: current.v,
        a: roundNumber(clampNumber(point.x, 0, 1), 2),
      }));
    };

    const presetCount = (): number => (options().presets ?? []).length;

    const focusedPreset = (): number => {
      const presets = options().presets ?? [];
      const chosen = presets.findIndex(
        (preset) => (parseColor(preset) ?? preset).toLowerCase() === get().value.toLowerCase(),
      );
      return chosen >= 0 ? chosen : clampNumber(get().presetFocus, 0, Math.max(0, presets.length - 1));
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
      reset() {
        if (options().value !== undefined) {
          return;
        }
        commit(hsvOf(get().initial), "reset");
      },
      setText(text) {
        set({ text });
      },
      settleText(text, event) {
        const parsed = parseColor(text);
        if (parsed === undefined) {
          set({ text: undefined });
          return;
        }
        set({ text: undefined });
        commit(hsvOf(parsed), "input-commit", event);
      },
      setChannel(channel, value, event) {
        if (!Number.isFinite(value)) {
          return;
        }
        const rgba = hexToRgb(get().value);
        if (channel === "alpha") {
          const current = get().hsv;
          commit(
            { h: current.h, s: current.s, v: current.v, a: roundNumber(clampNumber(value / 100, 0, 1), 2) },
            "channel-input",
            event,
          );
          return;
        }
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
          "channel-input",
          event,
        );
      },
      focusedPreset,
      movePreset(delta) {
        const count = presetCount();
        if (count === 0 || !isEnabled()) {
          return;
        }
        const from = focusedPreset();
        const next =
          delta === "first"
            ? 0
            : delta === "last"
              ? count - 1
              : clampNumber(from + delta, 0, count - 1);
        set({ presetFocus: next, presetFocusRequest: get().presetFocusRequest + 1 });
      },
      choosePreset(index, event) {
        const preset = (options().presets ?? [])[index];
        if (preset === undefined) {
          return;
        }
        const parsed = parseColor(preset);
        if (parsed === undefined) {
          return;
        }
        set({ presetFocus: index });
        commit(hsvOf(parsed), "item-press", event);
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
    const valueText = formatColor(hex, format);
    // The field shows what is being typed into it, the readout always the colour.
    const fieldText = state.text ?? valueText;
    const rgba = hexToRgb(hex);
    /** Whether a preset is the colour in effect; a preset is written in any format. */
    const isPreset = (preset: string): boolean =>
      preset !== "" && (parseColor(preset) ?? preset).toLowerCase() === hex.toLowerCase();
    // The chosen preset holds the list's tab stop, or the one last moved to.
    const chosenPreset = presets.findIndex((preset) => isPreset(preset));
    const rovingPreset =
      chosenPreset >= 0
        ? chosenPreset
        : clampNumber(state.presetFocus, 0, Math.max(0, presets.length - 1));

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
      commit: (next: Hsv, reason: PrimitiveColorPickerChangeReason, event: unknown) => void,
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
      commit(
        {
          h: base.h,
          s: roundNumber(clampNumber(s, 0, 1), 2),
          v: roundNumber(clampNumber(v, 0, 1), 2),
          a: base.a,
        },
        "step-key",
        event,
      );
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
      // The row slot: swatch, then the formatted value, so a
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
      // The trigger holds the swatch and nothing else: the stylesheet clamps it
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
        state: () => ({ text: valueText, value: hex }),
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
          tabindex: disabled ? -1 : 0,
          "aria-label": "Saturation and brightness",
          "aria-valuemin": 0,
          "aria-valuemax": 100,
          "aria-valuenow": percentageOf(current.s),
          "aria-valuetext": `Saturation ${String(percentageOf(current.s))}%, Brightness ${String(percentageOf(current.v))}%`,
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
      // A canvas for channels no gradient can draw. The stylesheet paints the
      // area with CSS, so it stays transparent; it exists for a host layering its own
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
          tabindex: disabled ? -1 : 0,
          "aria-label": "Hue",
          "aria-orientation": "horizontal",
          "aria-valuemin": 0,
          "aria-valuemax": 360,
          "aria-valuenow": Math.round(current.h),
          "aria-valuetext": `${String(Math.round(current.h))} degrees`,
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
            ctx.api.commit(
              {
                h: stroke.key === "End" ? 360 : ((hue % 360) + 360) % 360,
                s: base.s,
                v: base.v,
                a: base.a,
              },
              "step-key",
              event,
            );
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
          tabindex: disabled ? -1 : 0,
          "aria-label": "Alpha",
          "aria-orientation": "horizontal",
          "aria-valuemin": 0,
          "aria-valuemax": 100,
          "aria-valuenow": Math.round(current.a * 100),
          "aria-valuetext": `${String(Math.round(current.a * 100))}%`,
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
            ctx.api.commit(
              { h: base.h, s: base.s, v: base.v, a: roundNumber(clampNumber(alpha, 0, 1), 2) },
              "step-key",
              event,
            );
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
        selects: (currentState, opts) => [
          currentState.value,
          currentState.text,
          opts.format ?? "hex",
          opts.disabled === true,
        ],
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
        // Typing is not committing: a half-typed colour is not a colour, so the
        // field keeps the text until Enter or a blur, and text that names no
        // colour goes back to the one in effect rather than reading as black.
        on: (_state, _options, ctx) => {
          const settle = (event: unknown): void => {
            const value = inputValue(event);
            if (value === undefined || options.disabled === true) {
              return;
            }
            ctx.api.settleText(value, event);
          };
          return {
            input: (event) => {
              const value = inputValue(event);
              if (value === undefined || options.disabled === true) {
                return;
              }
              ctx.api.setText(value);
            },
            keydown: (event) => {
              const stroke = inputKeyStroke(event);
              if (stroke?.key !== "Enter") {
                return;
              }
              preventInputDefault(event);
              settle(event);
            },
            blur: settle,
          };
        },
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
      // The presets are a list of colours to choose from, so they are a listbox
      // of options: one tab stop for the whole list, and the arrows move inside
      // it.
      swatches: {
        tag: "div",
        role: "listbox",
        when: () => presets.length > 0,
        selects: (_currentState, opts) => [
          (opts.presets ?? []).length > 0,
          opts.disabled === true,
        ],
        attrs: (): Record<string, AttrValue> => ({
          role: "listbox",
          "aria-label": "Presets",
          "aria-orientation": "horizontal",
          "aria-disabled": disabled ? "true" : undefined,
          "data-part": "swatches",
          "data-slot": "color-picker-swatches",
          "data-disabled": disabled ? "" : undefined,
        }),
        bind: (el, ctx) =>
          bindRovingGroup(el as HTMLElement, ctx, {
            role: "option",
            valueAttr: "data-index",
            targetValue: (_current, api) => String(api.focusedPreset()),
            focusRequest: (current) => current.presetFocusRequest,
          }),
      },
      "swatch-item": {
        tag: "button",
        role: "option",
        when: (_state, _options, address) => {
          const index = address.index ?? -1;
          return index >= 0 && index < presets.length;
        },
        selects: (currentState, opts, address) => [
          (opts.presets ?? [])[address.index ?? -1],
          currentState.value,
          currentState.presetFocus,
          opts.disabled === true,
        ],
        state: (_state, _options, address) => {
          const preset = presets[address.index ?? -1];
          return {
            value: preset ?? "",
            selected:
              preset !== undefined && pickerColor.toLowerCase() === preset.toLowerCase(),
          };
        },
        attrs: (_state, _options, address): Record<string, AttrValue> => {
          const index = address.index ?? -1;
          const preset = presets[index] ?? "";
          const selected = isPreset(preset);
          return {
            type: "button",
            role: "option",
            "aria-selected": selected ? "true" : "false",
            // A swatch's only name is the colour it paints, so the name is that
            // colour in words.
            "aria-label": describeColor(preset),
            "aria-disabled": disabled ? "true" : undefined,
            tabindex: disabled ? -1 : index === rovingPreset ? 0 : -1,
            "data-preset": preset,
            "data-index": index,
            "data-slot": "color-picker-swatch-item",
            "data-part": "swatch-item",
            // A swatch is a colour chip, and a chip with no background is a
            // blank square. `data-selected` is what the stylesheet's selected
            // ring keys on.
            style: `background-color: ${preset};`,
            "data-selected": selected ? "" : undefined,
            disabled: disabled ? true : undefined,
          };
        },
        on: (_state, _options, ctx, address) => ({
          click: (event) => {
            ctx.api.choosePreset(address.index ?? -1, event);
          },
          keydown: (event) => {
            const stroke = inputKeyStroke(event);
            if (stroke === undefined || disabled) {
              return;
            }
            const step = PRESET_KEYS[stroke.key];
            if (step !== undefined) {
              preventInputDefault(event);
              ctx.api.movePreset(step);
              return;
            }
            if (stroke.key === "Enter" || stroke.key === " ") {
              preventInputDefault(event);
              ctx.api.choosePreset(address.index ?? -1, event);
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
            max: channel[3],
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
      // The form value carrier: one hidden input with the colour, so a named
      // picker submits and resets the way a native control does.
      "form-value": {
        tag: "input",
        when: (_state, opts) => (opts.name ?? "") !== "",
        selects: (currentState, opts) => [
          currentState.value,
          opts.name,
          opts.disabled === true,
        ],
        state: () => ({ value: hex, name: options.name ?? "" }),
        attrs: (): Record<string, AttrValue> => ({
          ...(formValueCarrier({
            name: options.name ?? "",
            type: "hidden",
            value: hex,
            disabled,
            slot: "color-picker-input-value",
          }) ?? {}),
          "data-part": "form-value",
        }),
        bind: (el, ctx) => {
          const input = el as HTMLInputElement;
          return bindFormCarrier(input, {
            focus: () => {
              const root = input.closest('[data-slot="color-picker"]');
              root?.querySelector<HTMLElement>('[role="slider"]')?.focus();
            },
            reset: () => {
              ctx.api.reset();
            },
          });
        },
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
    actions: {
      open: {},
      close: {},
      toggle: {},
      setChannel: { args: { channel: ["red", "green", "blue"], value: "number" } },
    },
  },
});

/** The hex a HSV names, through the foundation's conversion. */
function hsvToHexOf(hsv: Hsv): string {
  return rgbToHex(hsvToRgb(hsv));
}
