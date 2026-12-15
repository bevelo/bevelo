// A colour picker, on the headless kernel: the colour, the open panel and every
// interactive part's contract, with no element of its own.
//
// The maths lives in ../foundation/color (formats, conversions, contrast, gamut)
// and is imported, not copied. What is here is the input geometry — a point in
// this widget's area or strip — and the markup contract of the parts, so React and
// Solid can render the same picker with the same attributes, listeners and state.
//
// The picker edits one point in one colour space (`space`: hsv, hsl or oklch).
// The point is exact: it keeps its hue when the colour is grey and its precision
// when a hex would round it. The value the host sees is the point written in a
// gamut (`gamut`: srgb, p3 or false). An sRGB value is a normalized hex; a P3 or
// ungamuted value is oklch() text, because hex cannot hold those colours.
//
// The parts come in two shapes, and one option switches between them:
//
// - Whole (the default): the trigger row and the portalled panel. The panel
//   holds the area, the hue track, the hex field, the presets and the preview.
// - Composed (`parts: true`): the host owns every element, so the primitive
//   describes the inline structure instead — the area, the tracks, the text
//   field, the swatch, the eyedropper, the presets and the channel inputs — with no
//   trigger and no panel. The React and Solid composition roots set the flag; a
//   host writing its own adapter sets it too.
//
// The kernel owns the state and the listeners. The adapter owns the element, the
// portal, the dismissals, the positioning and the focus hand-in, because a
// DOM-free kernel cannot. `api.applyAreaPoint` / `applySliderPoint` are the pad
// doors the adapter's pointer listener calls; they drive ../interactions/createArea,
// which is DOM-free until a press.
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
  colorHex,
  colorToRgba,
  convertColor,
  describeColor,
  formatColor,
  formatColorValue,
  isInGamut,
  readColor,
  rgbaToColor,
  toGamut,
} from "../foundation/color";
import type { Color, ColorFormat, ColorGamut, Hsv, Rgba } from "../foundation/color";
import { createDetails, resolveSource } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";
import { formValueCarrier } from "../foundation/forms";
import { bindColorAreaCanvas } from "../bindings/color-area-canvas";
import { bindFormCarrier } from "../bindings/form-carrier";
import { bindRovingGroup } from "../bindings/roving-dom";
import { inputKeyStroke, inputPointer, inputValue, preventInputDefault } from "../kernel/input";
import { bindAnchoredPanel, bindAnchoredTrigger } from "../bindings/anchored-panel";
import {
  axesOf,
  channelOf,
  DEFAULT_AREA,
  fractionOf,
  sliderOf,
  hsvOfPoint,
  pointFromHsv,
  snapChannel,
  valueAt,
} from "./color-picker-space";
import type { ColorPickerChannel, ColorPickerSpace } from "./color-picker-space";

export type { ColorPickerSpace, ColorPickerChannel } from "./color-picker-space";
export { COLOR_PICKER_SPACES } from "./color-picker-space";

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

/** What a change or a commit reports after the colour. `color` is the point the
 * parts hold, which keeps a hue that a grey hex would lose. */
export type PrimitiveColorPickerChangeDetails = ChangeDetails<PrimitiveColorPickerChangeReason> & {
  readonly color: Color;
};

/** Where a pad gesture is: its press, one of its moves, or its release. */
export type PrimitiveColorPickerPadPhase = "press" | "move" | "end" | "cancel";

const LARGE_MULTIPLIER = 10;

/** The lightness and chroma an OKLCH hue track is drawn with; the hue is replaced along it. */
const HUE_TRACK_OKLCH: readonly [number, number, number] = [0.7, 0.15, 0];

/** The sample count of a slider's background gradient. */
const GRADIENT_SAMPLES = 13;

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

/** The point a colour names in a space; alpha is carried, channels converted. */
function pointOf(color: Color, space: ColorPickerSpace): Color {
  return convertColor(color, space);
}

/** The point a text names in a space, or undefined for text that names no colour. */
function pointOfText(text: string, space: ColorPickerSpace): Color | undefined {
  const color = readColor(text);
  return color === undefined ? undefined : pointOf(color, space);
}

/**
 * The value a point is written as: a hex in sRGB, `oklch()` text for a wider or
 * unbounded gamut. The point is mapped into the gamut first, so the value is always a
 * colour the screen can show.
 */
function valueOfPoint(point: Color, gamut: ColorGamut | false): string {
  if (gamut === "srgb") {
    return colorHex(point);
  }
  if (gamut === false) {
    return formatColorValue(convertColor(point, "oklch"));
  }
  return formatColorValue(convertColor(toGamut(point, gamut), "oklch"));
}

/** The value a text names, written in the picker's gamut; undefined for an unusable text. */
function valueOfText(
  text: string,
  space: ColorPickerSpace,
  gamut: ColorGamut | false,
): string | undefined {
  const point = pointOfText(text, space);
  return point === undefined ? undefined : valueOfPoint(point, gamut);
}

/** The point mapped into the gamut, which is the point a settled colour holds. */
function settledPoint(point: Color, gamut: ColorGamut | false): Color {
  return gamut === false ? point : toGamut(point, gamut);
}

/** Whether the point lies outside the gamut the picker is held to. */
function isOutside(point: Color, gamut: ColorGamut | false): boolean {
  return gamut !== false && !isInGamut(point, gamut);
}

/** The decimals a channel's own steps need, so a read-out does not carry float noise. */
function digitsOf(channel: ColorPickerChannel): number {
  return Math.max(0, Math.ceil(-Math.log10(channel.step)));
}

/** A channel's value as the text an accessible description reports. */
function channelText(channel: ColorPickerChannel, point: Color): string {
  return `${String(roundNumber(channel.read(point), digitsOf(channel)))}${channel.unit}`;
}

/** A fraction of a channel's range, as a whole percentage. */
function percentOf(channel: ColorPickerChannel, point: Color): number {
  return Math.round(fractionOf(channel, channel.read(point)) * 100);
}

/** A fraction of a maximum, to two decimals, as the slider parts report it. */
function shareOf(value: number, max: number): number {
  return max === 0 ? 0 : Math.round((value / max) * 10000) / 100;
}

/** The background of an area in HSV: the saturation/brightness square over its hue. */
function hsvAreaGradient(hue: number): string {
  return (
    "linear-gradient(to top, #000, transparent), " +
    `linear-gradient(to right, #fff, hsl(${String(Math.round(hue))} 100% 50%))`
  );
}

/** The background of an HSL area: saturation across, lightness up the box. */
function hslAreaGradient(hue: number): string {
  return (
    "linear-gradient(to top, #000, transparent 50%, #fff), " +
    `linear-gradient(to right, hsl(${String(Math.round(hue))} 0% 50%), hsl(${String(Math.round(hue))} 100% 50%))`
  );
}

/** A slider's gradient: thirteen samples along the channel, the rest of the point held. */
function sliderGradient(
  channel: ColorPickerChannel,
  point: Color,
  gamut: ColorGamut | false,
  vertical: boolean,
): string {
  const stops = Array.from({ length: GRADIENT_SAMPLES }, (_, at) => {
    const value = valueAt(channel, at / (GRADIENT_SAMPLES - 1));
    return valueOfPoint(channel.write(point, value), gamut);
  });
  return `linear-gradient(${vertical ? "to top" : "to right"}, ${stops.join(", ")})`;
}

export type PrimitiveColorPickerOptions = {
  /** Controlled colour. Left out, the picker keeps its own copy. */
  value?: string;
  /** Starting colour when the host does not control it. */
  defaultValue?: string;
  /** How the trigger and the field write the colour out. Defaults to hex in sRGB, oklch otherwise. */
  format?: ColorFormat;
  disabled?: boolean;
  /** Keeps the parts focusable and the value submitted; no gesture, key, text or preset changes it. */
  readOnly?: boolean;
  /** The colour space the area and the sliders edit. */
  space?: ColorPickerSpace;
  /** The gamut the value is held to: sRGB (hex), Display P3 or `false` for none (oklch text). */
  gamut?: ColorGamut | false;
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
  /** Reports the colour a gesture produced, as the value string. */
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
  /** The colour in effect, as the value string: a hex, or oklch text outside sRGB. */
  value: string;
  /** HSV alongside the value: hue is not recoverable from a hex. */
  hsv: Hsv;
  /** The edited coordinates in the picker's space, exact and not rounded through the value. */
  point: Color;
  /** The gamut `value` is written in. */
  gamut: ColorGamut | false;
  /** Whether a drag has taken the point outside the gamut; the value is the closest colour inside. */
  outOfGamut: boolean;
  open: boolean;
  /** The colour a form reset returns to. */
  initial: string;
  /** The preset the arrow keys moved to since the colour last changed; absent, the chosen one holds the tab stop. */
  presetFocus: number | undefined;
  /** Bumped whenever focus has to move to `presetFocus`. */
  presetFocusRequest: number;
  /** What the text field is showing while it is being typed into; absent when
   * it shows the colour in effect. */
  text: string | undefined;
};

export type PrimitiveColorPickerApi = {
  /** The colour in effect, as the value string. */
  value(): string;
  /** HSV of the colour in effect. */
  getHsv(): Hsv;
  /** The edited coordinates, in the picker's space. */
  getPoint(): Color;
  open(): void;
  close(): void;
  toggle(): void;
  isOpen(): boolean;
  /** Sets the colour from any colour text the picker reads, mapped into its gamut. Ignores `readOnly`: a host may set it. */
  setValue(text: string, event?: unknown): void;
  /** Commits an HSV colour, reporting the value it produced. Ignores `readOnly`: a host may set it. */
  commit(next: Hsv, reason?: PrimitiveColorPickerChangeReason, event?: unknown): void;
  /** Commits a point in the picker's space, as a gesture does: `readOnly` and `disabled` stop it. */
  commitColor(next: Color, reason?: PrimitiveColorPickerChangeReason, event?: unknown): void;
  /** Returns to the colour a form reset asks for. */
  reset(): void;
  /** Holds what is being typed into the text field, before it names a colour. */
  setText(text: string): void;
  /** Drops the text being typed, so the field shows the colour in effect again. */
  cancelText(): void;
  /** Reads what the text field holds; text that names no colour goes back. */
  settleText(text: string, event?: unknown): void;
  /** Writes one rgb or alpha channel of the current colour, keeping the others whole. */
  setChannel(channel: PrimitiveColorPickerChannel, value: number, event?: unknown): void;
  /** The preset that holds the swatch list's tab stop. */
  focusedPreset(): number;
  /** Moves the swatch list's tab stop by `delta`, or to an end. */
  movePreset(delta: number | "first" | "last"): void;
  /** Picks the preset at `index`. */
  choosePreset(index: number, event?: unknown): void;
  /**
   * Applies one position on an area, each axis a fraction of the pad's box. `scope`
   * names the area's channels ("x/y"); left out, the space's default pair. The
   * adapter measures; the primitive maps.
   */
  applyAreaPoint(
    point: PrimitiveColorPickerPadPoint,
    phase?: PrimitiveColorPickerPadPhase,
    scope?: string,
  ): void;
  /**
   * Applies one position on a slider: the x fraction (or the y, when vertical) of
   * the track's box. `scope` names the channel and orientation ("channel/orientation").
   */
  applySliderPoint(
    point: PrimitiveColorPickerPadPoint,
    phase?: PrimitiveColorPickerPadPhase,
    scope?: string,
  ): void;
  /** Applies one position on the saturation/brightness square. */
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

export const colorPickerPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveColorPickerOptions,
  PrimitiveColorPickerState,
  PrimitiveColorPickerApi
>({
  name: "color-picker",
  defaults: {
    defaultValue: "#000000",
    disabled: false,
    readOnly: false,
    space: "hsv",
    gamut: "srgb",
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
    readOnly: "boolean",
    space: "string",
    gamut: "value",
    label: "string",
    presets: "list",
    name: "string",
    parts: "boolean",
    onChange: "callback",
    onCommit: "callback",
    startPadSession: "callback",
  },
  state: (options) => {
    const space = options.space ?? "hsv";
    const gamut = options.gamut ?? "srgb";
    const black = pointOf({ space: "srgb", coords: [0, 0, 0], alpha: 1 }, space);
    const hosted = options.value === undefined ? undefined : pointOfText(options.value, space);
    const start = valueOfText(options.defaultValue ?? "", space, gamut) ?? valueOfPoint(black, gamut);
    const point = settledPoint(hosted ?? pointOfText(options.defaultValue ?? "", space) ?? black, gamut);
    return {
      value: valueOfPoint(point, gamut),
      hsv: hsvOfPoint(point),
      point,
      gamut,
      outOfGamut: false,
      open: false,
      initial: start,
      presetFocus: undefined,
      presetFocusRequest: 0,
      text: undefined,
    };
  },
  sync: (options, state) => {
    const partial: Partial<PrimitiveColorPickerState> = {};
    const space = options.space ?? "hsv";
    const gamut = options.gamut ?? "srgb";
    // Like `defaultChecked`, a new default changes what a reset returns to.
    const start = valueOfText(options.defaultValue ?? "", space, gamut) ?? "#000000";
    if (start !== state.initial) {
      partial.initial = start;
    }
    // A new space or gamut keeps the colour and writes it the new way.
    let held = state.value;
    if (state.point.space !== space || state.gamut !== gamut) {
      const point = settledPoint(pointOf(state.point, space), gamut);
      held = valueOfPoint(point, gamut);
      partial.gamut = gamut;
      partial.point = point;
      partial.hsv = hsvOfPoint(point);
      partial.value = held;
      partial.outOfGamut = false;
    }
    // The host's value is the source of truth whenever it is present, but a value
    // equal to the one in effect (the echo of a change just reported) keeps the
    // point, so a hue and an exact coordinate survive the round trip.
    if (options.value !== undefined && options.value !== held) {
      const next = valueOfText(options.value, space, gamut);
      if (next !== undefined && next !== held) {
        const point = settledPoint(pointOfText(options.value, space) ?? state.point, gamut);
        partial.value = next;
        partial.presetFocus = undefined;
        partial.point = point;
        partial.hsv = hsvOfPoint(point);
        partial.outOfGamut = false;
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
    /** Whether a gesture may change the colour: enabled and not read-only. */
    const isEditable = (): boolean => isEnabled() && options().readOnly !== true;
    const space = (): ColorPickerSpace => options().space ?? "hsv";
    const gamut = (): ColorGamut | false => options().gamut ?? "srgb";

    const isOpen = (): boolean => isEnabled() && get().open;

    /** The colour the running pad gesture started from, and why it last changed. */
    let gesture:
      | { readonly start: string; reason: PrimitiveColorPickerChangeReason; event: unknown }
      | undefined;

    /**
     * Holds `next` as the point and reports its value. A point outside the gamut is
     * held as it is, with the flag set; the value is then the closest colour inside.
     */
    const change = (
      next: Color,
      reason: PrimitiveColorPickerChangeReason,
      event: unknown,
    ): boolean => {
      const hex = valueOfPoint(next, gamut());
      const outOfGamut = isOutside(next, gamut());
      // The hue can change while the value does not (End at 360 is the same colour
      // as 0); the point is kept either way, and only a real colour change reports.
      if (hex === get().value) {
        set({ point: next, hsv: hsvOfPoint(next), outOfGamut, text: undefined });
        return false;
      }
      const details = Object.assign(
        createDetails<PrimitiveColorPickerChangeReason>({
          reason,
          ...(event === undefined ? {} : { event }),
        }),
        { color: next },
      );
      emit("onChange", hex, details);
      if (details.canceled) {
        return false;
      }
      set({
        point: next,
        hsv: hsvOfPoint(next),
        value: hex,
        outOfGamut,
        text: undefined,
        presetFocus: undefined,
      });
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
        color: get().point,
      });
    };

    /** Maps a point that left the gamut back inside it, once a drag has ended. */
    const settleOutside = (): void => {
      if (get().outOfGamut) {
        const point = settledPoint(get().point, gamut());
        set({ point, hsv: hsvOfPoint(point), outOfGamut: false });
      }
    };

    /** One step of a gesture that both changes and settles at once. A keyboard,
     * a text entry or a preset maps its colour into the gamut before it lands. */
    const apply = (
      next: Color,
      reason: PrimitiveColorPickerChangeReason,
      event: unknown,
      guarded: boolean,
    ): void => {
      if (guarded ? !isEditable() : !isEnabled()) {
        return;
      }
      const start = get().value;
      if (change(settledPoint(next, gamut()), reason, event)) {
        settle(start, reason, event);
      }
    };

    /** Runs one pad position through `place`, keeping the gesture's bookkeeping. */
    const pad = (
      phase: PrimitiveColorPickerPadPhase,
      place: (current: Color) => Color,
      event?: unknown,
    ): void => {
      if (!isEditable()) {
        return;
      }
      if (phase === "cancel") {
        gesture = undefined;
        settleOutside();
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
      if (change(place(get().point), reason, event) && running !== undefined) {
        running.reason = reason;
      }
      if (phase === "end") {
        settleOutside();
        if (running !== undefined) {
          gesture = undefined;
          settle(running.start, running.reason, event);
        }
      }
    };

    /** An area pad: x and y each map a fraction of the box onto one channel. */
    const padArea = (
      scope: string | undefined,
      point: PrimitiveColorPickerPadPoint,
      phase: PrimitiveColorPickerPadPhase,
    ): void => {
      const axes = axesOf(space(), scope);
      pad(phase, (current) => {
        const x = snapChannel(axes.x, valueAt(axes.x, clampNumber(point.x, 0, 1)));
        // The top of the box is the channel's top of range.
        const y = snapChannel(axes.y, valueAt(axes.y, 1 - clampNumber(point.y, 0, 1)));
        return axes.y.write(axes.x.write(current, x), y);
      });
    };

    /** A slider pad: the box's x (or y, vertical) names one channel's value. */
    const padSlider = (
      scope: string | undefined,
      fallback: string,
      point: PrimitiveColorPickerPadPoint,
      phase: PrimitiveColorPickerPadPhase,
    ): void => {
      const { channel, vertical } = sliderOf(space(), fallback, scope);
      pad(phase, (current) => {
        const fraction = vertical ? 1 - clampNumber(point.y, 0, 1) : clampNumber(point.x, 0, 1);
        let value = snapChannel(channel, valueAt(channel, fraction));
        // A hue at the top of its track is the same hue as the bottom.
        if (channel.wraps && value >= channel.max) {
          value = channel.min;
        }
        return channel.write(current, value);
      });
    };

    const presetCount = (): number => (options().presets ?? []).length;

    const focusedPreset = (): number => {
      const presets = options().presets ?? [];
      const current = valueOfPoint(get().point, gamut());
      const chosen = presets.findIndex(
        (preset) => (valueOfText(preset, space(), gamut()) ?? preset).toLowerCase() === current.toLowerCase(),
      );
      return clampNumber(get().presetFocus ?? chosen, 0, Math.max(0, presets.length - 1));
    };

    return {
      value() {
        return get().value;
      },
      getHsv() {
        return get().hsv;
      },
      getPoint() {
        return get().point;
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
      commit(next, reason = "imperative", event) {
        apply(pointOf(pointFromHsv(next), space()), reason, event, false);
      },
      setValue(text, event) {
        const point = pointOfText(text, space());
        if (point !== undefined) {
          apply(point, "imperative", event, false);
        }
      },
      commitColor(next, reason = "imperative", event) {
        apply(next, reason, event, true);
      },
      reset() {
        if (options().value !== undefined) {
          return;
        }
        const point = pointOfText(get().initial, space());
        if (point !== undefined) {
          apply(point, "reset", undefined, false);
        }
      },
      setText(text) {
        set({ text });
      },
      cancelText() {
        set({ text: undefined });
      },
      settleText(text, event) {
        const point = pointOfText(text, space());
        set({ text: undefined });
        if (point === undefined || !isEditable()) {
          return;
        }
        apply(point, "input-commit", event, true);
      },
      setChannel(channel, value, event) {
        if (!Number.isFinite(value) || !isEditable()) {
          return;
        }
        if (channel === "alpha") {
          apply(
            channelOf(space(), "alpha").write(get().point, clampNumber(value, 0, 100)),
            "channel-input",
            event,
            true,
          );
          return;
        }
        const rgba = colorToRgba(settledPoint(get().point, "srgb"));
        const byte = Math.round(clampNumber(value, 0, 255));
        const next = rgbaToColor({
          r: channel === "red" ? byte : rgba.r,
          g: channel === "green" ? byte : rgba.g,
          b: channel === "blue" ? byte : rgba.b,
          a: rgba.a,
        });
        apply(pointOf(next, space()), "channel-input", event, true);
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
        if (preset === undefined || !isEditable()) {
          return;
        }
        const point = pointOfText(preset, space());
        if (point === undefined) {
          return;
        }
        set({ presetFocus: index });
        apply(point, "item-press", event, true);
      },
      applyAreaPoint(point, phase = "press", scope) {
        padArea(scope, point, phase);
      },
      applySliderPoint(point, phase = "press", scope) {
        padSlider(scope, "hue", point, phase);
      },
      applySquarePoint(point, phase = "press") {
        padArea(undefined, point, phase);
      },
      applyHuePoint(point, phase = "press") {
        padSlider(undefined, "hue", point, phase);
      },
      applyAlphaPoint(point, phase = "press") {
        padSlider(undefined, "alpha", point, phase);
      },
    };
  },
  slots: (state, options) => {
    const space = options.space ?? "hsv";
    const gamut = options.gamut ?? "srgb";
    const point = state.point;
    const hex = state.value;
    const outOfGamut = state.outOfGamut;
    const readOnly = options.readOnly === true;
    const disabled = options.disabled === true;
    const open = !disabled && state.open;
    const composed = options.parts === true;
    const format: ColorFormat = options.format ?? (gamut === "srgb" ? "hex" : "oklch");
    const presets = options.presets ?? [];
    const name = (options.label ?? "") === "" ? "Color" : (options.label as string);
    const valueText = gamut === "srgb" ? formatColor(hex, format) : hex;
    // The field shows what is being typed into it, the readout always the colour.
    const fieldText = state.text ?? valueText;
    /** The colour a part paints: the value, which is the point inside the gamut. */
    const paint = hex;
    /** Whether a preset is the colour in effect; a preset is written in any format. */
    const isPreset = (preset: string): boolean =>
      preset !== "" && (valueOfText(preset, space, gamut) ?? preset).toLowerCase() === hex.toLowerCase();
    // The preset last moved to holds the list's tab stop, or the chosen one.
    const chosenPreset = presets.findIndex((preset) => isPreset(preset));
    const rovingPreset = clampNumber(
      state.presetFocus ?? chosenPreset,
      0,
      Math.max(0, presets.length - 1),
    );

    /** A style declaration only the composed form writes. */
    const inline = (declarations: string): string | undefined =>
      composed ? declarations : undefined;

    /** The attributes every part carries while its state says so. */
    const stateAttrs = (): Record<string, AttrValue> => ({
      "data-out-of-gamut": outOfGamut ? "" : undefined,
      "data-readonly": readOnly ? "" : undefined,
    });
    /** The selects every part compares: the point, the gamut flag and the read-only flag. */
    const pointSelects = (currentState: typeof state, opts: typeof options): unknown[] => [
      ...currentState.point.coords,
      currentState.point.alpha,
      currentState.outOfGamut,
      opts.readOnly === true,
      opts.space ?? "hsv",
      opts.gamut ?? "srgb",
      currentState.value,
    ];
    /** The state every part hands its render callback. */
    const partState = (): { color: Color; outOfGamut: boolean } => ({ color: point, outOfGamut });

    // The area's axes and the sliders' channels come from the part address; the
    // default HSV pair and the hue track are the ones every host without an address
    // gets, and their attributes stay as they were.
    const hueDegrees = convertColor(point, "hsv").coords[0];
    /** The gradient an area paints under its thumb, where its two channels have one. */
    const areaBackground = (scope: string | undefined): string | undefined => {
      const pair = scope === undefined || scope === "" ? DEFAULT_AREA[space] : scope;
      if (space === "hsv" && pair === DEFAULT_AREA.hsv) {
        return hsvAreaGradient(hueDegrees);
      }
      if (space === "hsl" && pair === DEFAULT_AREA.hsl) {
        return hslAreaGradient(hueDegrees);
      }
      return undefined;
    };

    /** The area's key contract: arrows adjust by one step, Shift by ten. */
    const areaKeydown = (
      event: unknown,
      scope: string | undefined,
      api: PrimitiveColorPickerApi,
    ): void => {
      const stroke = inputKeyStroke(event);
      if (readOnly || disabled || stroke === undefined) {
        return;
      }
      const axes = axesOf(space, scope);
      const base = api.getPoint();
      const multiplier = stroke.shiftKey ? LARGE_MULTIPLIER : 1;
      const xValue = axes.x.read(base);
      const yValue = axes.y.read(base);
      let x = xValue;
      let y = yValue;
      if (stroke.key === "ArrowLeft") {
        x -= axes.x.step * multiplier;
      } else if (stroke.key === "ArrowRight") {
        x += axes.x.step * multiplier;
      } else if (stroke.key === "ArrowUp") {
        y += axes.y.step * multiplier;
      } else if (stroke.key === "ArrowDown") {
        y -= axes.y.step * multiplier;
      } else if (stroke.key === "PageUp") {
        y += (axes.y.max - axes.y.min) / 10;
      } else if (stroke.key === "PageDown") {
        y -= (axes.y.max - axes.y.min) / 10;
      } else if (stroke.key === "Home") {
        x = axes.x.min;
      } else if (stroke.key === "End") {
        x = axes.x.max;
      } else {
        return;
      }
      preventInputDefault(event);
      const next = axes.y.write(
        axes.x.write(base, snapChannel(axes.x, x)),
        snapChannel(axes.y, y),
      );
      api.commitColor(next, "step-key", event);
    };

    /** The slider's key contract: arrows by one step, Shift by ten, Home and End at the ends. */
    const sliderKeydown = (
      event: unknown,
      scope: string | undefined,
      fallback: string,
      api: PrimitiveColorPickerApi,
    ): void => {
      const stroke = inputKeyStroke(event);
      if (readOnly || disabled || stroke === undefined) {
        return;
      }
      const { channel } = sliderOf(space, fallback, scope);
      const base = api.getPoint();
      const current = channel.read(base);
      const step = channel.step * (stroke.shiftKey ? LARGE_MULTIPLIER : 1);
      let value: number;
      if (stroke.key === "ArrowLeft" || stroke.key === "ArrowDown") {
        value = current - step;
      } else if (stroke.key === "ArrowRight" || stroke.key === "ArrowUp") {
        value = current + step;
      } else if (stroke.key === "PageUp") {
        value = current + (channel.max - channel.min) / 10;
      } else if (stroke.key === "PageDown") {
        value = current - (channel.max - channel.min) / 10;
      } else if (stroke.key === "Home") {
        value = channel.min;
      } else if (stroke.key === "End") {
        // The far end of a wrapping track is its top: the number the user asked for.
        value = channel.max;
      } else {
        return;
      }
      preventInputDefault(event);
      if (channel.wraps && stroke.key !== "End" && stroke.key !== "Home") {
        const span = channel.max - channel.min;
        value = (((value - channel.min) % span) + span) % span + channel.min;
      }
      api.commitColor(channel.write(base, snapChannel(channel, value)), "step-key", event);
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
          ...pointSelects(currentState, opts),
        ],
        state: () => ({
          open,
          disabled,
          composed,
          readOnly,
          value: hex,
          color: point,
          outOfGamut,
          hsv: state.hsv,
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
                ...stateAttrs(),
              }
            : {
                "data-slot": "color-picker",
                "data-state": open ? "open" : "closed",
                "data-disabled": disabled ? "" : undefined,
                "data-format": format,
                "data-color": hex,
                ...stateAttrs(),
              },
      },
      // The row slot: swatch, then the formatted value, so a
      // convenience picker still reads as one line.
      row: {
        tag: "div",
        when: () => !composed,
        state: () => ({ ...partState() }),
        attrs: (): Record<string, AttrValue> => ({ "data-slot": "row" }),
      },
      trigger: {
        tag: "button",
        when: () => !composed,
        state: () => ({ open, disabled, color: point, outOfGamut }),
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
        state: () => ({ ...partState() }),
        attrs: (): Record<string, AttrValue> => ({
          "data-swatch": "",
          "data-part": "swatch",
          "data-slot": "color-picker-swatch",
          "aria-hidden": "true",
          style: `background-color: ${paint};`,
        }),
      },
      value: {
        tag: "span",
        when: () => !composed,
        state: () => ({ text: valueText, value: hex, ...partState() }),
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
        state: () => ({ open, showing: open, ...partState() }),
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
        state: () => ({ ...partState() }),
        attrs: (): Record<string, AttrValue> => ({ "data-slot": "panel-content" }),
      },
      area: {
        tag: "div",
        role: "slider",
        selects: (currentState, opts, address) => [
          address.scope ?? "",
          opts.disabled === true,
          ...pointSelects(currentState, opts),
        ],
        state: (_state, _options, address) => ({
          value: hex,
          hsv: state.hsv,
          saturation: percentageOf(state.hsv.s),
          brightness: percentageOf(state.hsv.v),
          ...partState(),
          ...areaReadout(address.scope),
        }),
        attrs: (_state, _options, address): Record<string, AttrValue> => {
          const axes = axesOf(space, address.scope);
          const xValue = roundNumber(axes.x.read(point), digitsOf(axes.x));
          const background = areaBackground(address.scope);
          return {
            role: "slider",
            tabindex: disabled ? -1 : 0,
            "aria-label": `${axes.x.name} and ${axes.y.name.toLowerCase()}`,
            "aria-valuemin": axes.x.min,
            "aria-valuemax": axes.x.max,
            "aria-valuenow": xValue,
            "aria-valuetext": `${axes.x.name} ${channelText(axes.x, point)}, ${axes.y.name} ${channelText(axes.y, point)}`,
            "aria-disabled": disabled ? "true" : undefined,
            "data-square": "",
            "data-part": "area",
            "data-slot": "color-picker-area",
            ...(space === "hsv"
              ? {
                  "data-saturation": percentageOf(state.hsv.s),
                  "data-brightness": percentageOf(state.hsv.v),
                }
              : {}),
            style: `position: relative;${background === undefined ? "" : ` --color-area-background: ${background};`}`,
            ...stateAttrs(),
          };
        },
        on: (_state, _options, ctx, address) => ({
          keydown: (event) => {
            areaKeydown(event, address.scope, ctx.api);
          },
          pointerdown: (event) => {
            if (inputPointer(event) === undefined || disabled || readOnly) {
              return;
            }
            colorPickerPadSessionProbe(options, event, "[data-square]", (at, phase) => {
              ctx.api.applyAreaPoint(at, phase, address.scope);
            });
          },
        }),
        bind: bindColorPickerSurface,
      },
      "area-thumb": {
        tag: "span",
        state: (_state, _options, address) => ({
          saturation: percentageOf(state.hsv.s),
          brightness: percentageOf(state.hsv.v),
          ...partState(),
          ...areaReadout(address.scope),
        }),
        attrs: (_state, _options, address): Record<string, AttrValue> => {
          const axes = axesOf(space, address.scope);
          return {
            "aria-hidden": "true",
            "data-part": "area-thumb",
            "data-slot": "color-picker-area-thumb",
            ...(space === "hsv"
              ? {
                  "data-saturation": percentageOf(state.hsv.s),
                  "data-brightness": percentageOf(state.hsv.v),
                }
              : {}),
            style: `position: absolute; left: ${String(percentOf(axes.x, point))}%; top: ${String(100 - percentOf(axes.y, point))}%; --color-picker-color: ${paint};`,
            ...stateAttrs(),
          };
        },
      },
      // A canvas for channels no gradient can draw, stretched over the area. It
      // stays clear where a gradient draws them, and never takes the pointer.
      "area-canvas": {
        tag: "canvas",
        when: () => composed,
        state: () => ({ ...partState() }),
        attrs: (): Record<string, AttrValue> => ({
          "aria-hidden": "true",
          "data-part": "area-canvas",
          "data-slot": "color-picker-area-canvas",
          style: inline("position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none;"),
        }),
        bind: (el, ctx) => bindColorAreaCanvas(el, ctx),
      },
      slider: {
        tag: "div",
        role: "slider",
        selects: (currentState, opts, address) => [
          address.scope ?? "",
          opts.disabled === true,
          ...pointSelects(currentState, opts),
        ],
        state: (_state, _options, address) => ({
          value: Math.round(state.hsv.h),
          disabled,
          ...partState(),
          ...sliderReadout(address.scope, "hue"),
        }),
        attrs: (_state, _options, address): Record<string, AttrValue> =>
          sliderAttrs(address.scope, "hue", "slider"),
        on: (_state, _options, ctx, address) => ({
          keydown: (event) => {
            sliderKeydown(event, address.scope, "hue", ctx.api);
          },
          pointerdown: (event) => {
            if (inputPointer(event) === undefined || disabled || readOnly) {
              return;
            }
            colorPickerPadSessionProbe(options, event, sliderSelector(address.scope, "hue", "slider"), (at, phase) => {
              ctx.api.applySliderPoint(at, phase, address.scope ?? "hue/horizontal");
            });
          },
        }),
        bind: bindColorPickerSurface,
      },
      "slider-thumb": {
        tag: "span",
        attrs: (_state, _options, address): Record<string, AttrValue> =>
          sliderThumbAttrs(address.scope, "hue"),
        state: (_state, _options, address) => ({ ...partState(), ...sliderReadout(address.scope, "hue") }),
      },
      // The alpha track is the composed form's: the convenience panel keeps one
      // hue track and a hex field, whose eight-digit form is how opacity is set.
      "alpha-slider": {
        tag: "div",
        role: "slider",
        when: () => composed,
        selects: (currentState, opts, address) => [
          opts.parts === true,
          address.scope ?? "",
          opts.disabled === true,
          ...pointSelects(currentState, opts),
        ],
        state: (_state, _options, address) => ({
          value: Math.round(state.hsv.a * 100),
          disabled,
          ...partState(),
          ...sliderReadout(address.scope, "alpha"),
        }),
        attrs: (_state, _options, address): Record<string, AttrValue> =>
          sliderAttrs(address.scope, "alpha", "alpha-slider"),
        on: (_state, _options, ctx, address) => ({
          keydown: (event) => {
            sliderKeydown(event, address.scope, "alpha", ctx.api);
          },
          pointerdown: (event) => {
            if (inputPointer(event) === undefined || disabled || readOnly) {
              return;
            }
            colorPickerPadSessionProbe(options, event, sliderSelector(address.scope, "alpha", "alpha-slider"), (at, phase) => {
              ctx.api.applySliderPoint(at, phase, address.scope ?? "alpha/horizontal");
            });
          },
        }),
        bind: bindColorPickerSurface,
      },
      "alpha-slider-thumb": {
        tag: "span",
        when: () => composed,
        attrs: (_state, _options, address): Record<string, AttrValue> =>
          sliderThumbAttrs(address.scope, "alpha", "alpha-slider-thumb"),
        state: (_state, _options, address) => ({ ...partState(), ...sliderReadout(address.scope, "alpha") }),
      },
      // The text field, written in whatever format the picker is set to. The
      // parser reads all four formats, so the field can accept the one it prints.
      input: {
        tag: "input",
        selects: (currentState, opts) => [
          currentState.text,
          opts.format ?? "hex",
          ...pointSelects(currentState, opts),
        ],
        state: () => ({ text: fieldText, value: hex, format, ...partState() }),
        attrs: (): Record<string, AttrValue> => ({
          type: "text",
          "aria-label": format === "hex" ? "Hex color value" : `${format} color value`,
          "data-hex": format === "hex" ? "" : undefined,
          "data-format": format,
          "data-part": "input",
          "data-slot": "color-picker-input",
          value: fieldText,
          disabled: disabled ? true : undefined,
          readonly: readOnly ? true : undefined,
          spellcheck: "false",
          autocomplete: "off",
          ...stateAttrs(),
        }),
        // Typing is not committing: a half-typed colour is not a colour, so the
        // field keeps the text until Enter or a blur, and text that names no
        // colour goes back to the one in effect rather than reading as black.
        on: (_state, _options, ctx) => {
          const settle = (event: unknown): void => {
            const value = inputValue(event);
            if (value === undefined || options.disabled === true || options.readOnly === true) {
              return;
            }
            ctx.api.settleText(value, event);
          };
          return {
            input: (event) => {
              const value = inputValue(event);
              if (value === undefined || options.disabled === true || options.readOnly === true) {
                return;
              }
              ctx.api.setText(value);
            },
            keydown: (event) => {
              const stroke = inputKeyStroke(event);
              if (stroke?.key === "Escape") {
                // Escape puts the value back: the field shows the colour in effect again.
                preventInputDefault(event);
                ctx.api.cancelText();
                return;
              }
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
        selects: (currentState, opts) => [opts.parts === true, ...pointSelects(currentState, opts)],
        state: () => ({ ...partState() }),
        attrs: (): Record<string, AttrValue> => ({
          role: "img",
          "aria-label": `Color ${hex}`,
          "data-swatch": "",
          "data-part": "swatch",
          "data-slot": "color-picker-swatch",
          style: inline(`background-color: ${paint}`),
          ...stateAttrs(),
        }),
      },
      // The eyedropper: a button that reads one pixel from the screen. Where the
      // API is missing the button is disabled and says why in its title, which
      // is the honest answer — hiding it would shift a host's layout between
      // browsers.
      "eye-dropper": {
        tag: "button",
        when: () => composed,
        state: () => ({ supported: hasEyeDropper(), disabled, readOnly, ...partState() }),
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
          ...stateAttrs(),
        }),
        on: (_state, _options, ctx) => ({
          click: () => {
            if (options.disabled === true || options.readOnly === true || !hasEyeDropper()) {
              return;
            }
            const picked = pickFromScreen();
            if (picked === undefined) {
              return;
            }
            void picked.then(
              (pickedHex) => {
                const parsed = pointOfText(pickedHex, space);
                if (parsed !== undefined) {
                  ctx.api.commitColor(parsed, "eye-drop");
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
          opts.readOnly === true,
        ],
        state: () => ({ ...partState() }),
        attrs: (): Record<string, AttrValue> => ({
          role: "listbox",
          "aria-label": "Presets",
          "aria-orientation": "horizontal",
          "aria-disabled": disabled ? "true" : undefined,
          "data-part": "swatches",
          "data-slot": "color-picker-swatches",
          "data-disabled": disabled ? "" : undefined,
          ...stateAttrs(),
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
          opts.readOnly === true,
          currentState.outOfGamut,
        ],
        state: (_state, _options, address) => {
          const preset = presets[address.index ?? -1];
          return {
            value: preset ?? "",
            selected: preset !== undefined && hex.toLowerCase() === preset.toLowerCase(),
            ...partState(),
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
            ...stateAttrs(),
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
            value: channel === undefined ? 0 : Math.round(channel[2](colorToRgba(settledPoint(point, "srgb")))),
            ...partState(),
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
            value: Math.round(channel[2](colorToRgba(settledPoint(point, "srgb")))),
            "aria-label": channel[1],
            "data-channel": channel[0],
            "data-part": "channel-input",
            "data-slot": "color-picker-channel-input",
            disabled: disabled ? true : undefined,
            readonly: readOnly ? true : undefined,
            ...stateAttrs(),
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
            ctx.api.setChannel(channel[0], numeric, event);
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
        state: () => ({ value: hex, name: options.name ?? "", ...partState() }),
        attrs: (): Record<string, AttrValue> => ({
          ...formValueCarrier({
            name: options.name ?? "",
            type: "hidden",
            value: hex,
            disabled,
            slot: "color-picker-input-value",
          }),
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
        state: () => ({ ...partState() }),
        attrs: (): Record<string, AttrValue> => ({
          "data-preview": "",
          "aria-hidden": "true",
          style: `background-color: ${paint}; --color-picker-color: ${paint};`,
        }),
      },
    };

    /** The area's read-out for its scope: its two channel names, so a render callback can label itself. */
    function areaReadout(scope: string | undefined): { axes: readonly [string, string] } {
      const axes = axesOf(space, scope);
      return { axes: [axes.x.key, axes.y.key] };
    }

    /** A slider's read-out for its scope and default channel: the channel, its value and its orientation. */
    function sliderReadout(
      scope: string | undefined,
      fallback: string,
    ): { channel: string; channelValue: number; vertical: boolean } {
      const { channel, vertical } = sliderOf(space, fallback, scope);
      return {
        channel: channel.key,
        channelValue: roundNumber(channel.read(point), digitsOf(channel)),
        vertical,
      };
    }

    /** The element a slider's pointer session measures: the selector the default channel has always used. */
    function sliderSelector(scope: string | undefined, fallback: string, part: string): string {
      if (scope === undefined) {
        return fallback === "hue" ? "[data-hue]" : "[data-alpha]";
      }
      const { channel } = sliderOf(space, fallback, scope);
      return `[data-part="${part}"][data-channel="${channel.key}"]`;
    }

    /** The percentage of the saturation or brightness the HSV parts report. */
    function percentageOf(value: number): number {
      return Math.round(value * 100);
    }

    /** A slider track's attributes for its scope: its channel, orientation and gradient. */
    function sliderAttrs(
      scope: string | undefined,
      fallback: string,
      part: "slider" | "alpha-slider",
    ): Record<string, AttrValue> {
      const { channel, vertical } = sliderOf(space, fallback, scope);
      const share = shareOf(channel.read(point) - channel.min, channel.max - channel.min);
      const valueNow = roundNumber(channel.read(point), digitsOf(channel));
      const isHue = channel.key === "hue";
      // A hue track shows every hue at full strength, so it stays readable while
      // the colour is grey or black.
      const background =
        isHue && space !== "oklch"
          ? `linear-gradient(${vertical ? "to top" : "to right"}, ${Array.from(
              { length: GRADIENT_SAMPLES },
              (_, at) => `hsl(${String(Math.round((360 * at) / (GRADIENT_SAMPLES - 1)))} 100% 50%)`,
            ).join(", ")})`
          : channel.key === "alpha"
            ? `linear-gradient(${vertical ? "to top" : "to right"}, transparent, ${valueOfPoint({ ...point, alpha: 1 }, gamut)})`
            : sliderGradient(
                channel,
                isHue ? { space: "oklch", coords: HUE_TRACK_OKLCH, alpha: 1 } : { ...point, alpha: 1 },
                gamut,
                vertical,
              );
      return {
        role: "slider",
        tabindex: disabled ? -1 : 0,
        "aria-label": channel.name,
        "aria-orientation": vertical ? "vertical" : "horizontal",
        "aria-valuemin": channel.min,
        "aria-valuemax": channel.max,
        "aria-valuenow": valueNow,
        "aria-valuetext": channelText(channel, point),
        "aria-disabled": disabled ? "true" : undefined,
        "aria-readonly": readOnly ? "true" : undefined,
        ...(isHue ? { "data-hue": "" } : {}),
        ...(channel.key === "alpha" ? { "data-alpha": "" } : {}),
        "data-part": part,
        "data-slot": "color-picker-slider",
        "data-channel": channel.key,
        "data-percent": share,
        style: `position: relative; --color-slider-background: ${background}; --color-slider-thumb-position: ${String(share)}%;`,
        ...stateAttrs(),
      };
    }

    /** A slider thumb's attributes for its scope and default channel. */
    function sliderThumbAttrs(
      scope: string | undefined,
      fallback: string,
      part = "slider-thumb",
    ): Record<string, AttrValue> {
      const { channel, vertical } = sliderOf(space, fallback, scope);
      const share = shareOf(channel.read(point) - channel.min, channel.max - channel.min);
      const place = vertical
        ? `left: 50%; top: ${String(100 - share)}%;`
        : `left: ${String(share)}%; top: 50%;`;
      return {
        "aria-hidden": "true",
        // Both tracks share a data-slot (the stylesheets paint them alike) and
        // are told apart by data-part: an adapter cannot otherwise name the
        // second of two same-named siblings.
        "data-part": part,
        "data-slot": "color-picker-slider-thumb",
        "data-channel": channel.key,
        "data-percent": share,
        style: `position: absolute; ${place} --color-picker-color: ${paint};`,
        ...stateAttrs(),
      };
    }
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

