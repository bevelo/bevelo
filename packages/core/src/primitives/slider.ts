// A slider on the headless kernel: one or more thumbs over a range.
//
// The value is a number for one thumb, or an array with one number per thumb
// for a range, sorted. Thumbs never pass each other and stay
// `minStepsBetweenThumbs` steps apart. The pure decisions (snapping, limits,
// keys, which thumb a press picks) are in ./slider-logic.
//
// Each thumb wraps a native `<input type="range">`. That input takes focus,
// carries the slider role and the value, and is what a phone's screen reader
// adjusts with its own gestures. Its range ends at its neighbours, as the APG
// multi-thumb slider says, and `aria-valuetext` reads the formatted value.
//
// The api holds no element. The bindings in ../bindings/slider measure the
// track, read the writing direction and turn pointer and key input into calls
// here; each call answers with what changed, and the binding performs the DOM
// effects: focusing a thumb's input and sending the form its `input` and
// `change` events.
//
// `onChange` reports every step of a drag or a key with cancellable details.
// `onCommit` reports once an interaction that changed the value ends: the
// pointer lifts, the key comes up, or a screen reader adjusts it.
//
// Parts: root (role=group), control (where presses land), track, fill, thumb
// and thumb-input (one per thumb, addressed by index), value (an <output>)
// and input (the hidden form carrier, present when the slider has a name).
//
// @stable

import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import { generateId } from "../id";
import { createDetails, resolveSource } from "../kernel/details";
import type { ChangeDetails, ChangeSource } from "../kernel/details";
import { decimalsOf, formatNumber } from "../foundation/number";
import {
  bindSliderControl,
  bindSliderRoot,
  bindSliderThumbInput,
  sliderThumbInputListeners,
} from "../bindings/slider";
import {
  clamp,
  joinRange,
  keyTarget,
  limitsBetween,
  parseRange,
  percentAlong,
  placeThumb,
  settleValues,
  sliderRange,
  stackOf,
  thumbForDirection,
  thumbForPress,
  thumbLimits,
} from "./slider-logic";
import type { SliderRange } from "./slider-logic";

/** A slider's value: a number for one thumb, one number per thumb for a range. */
export type SliderValue = number | number[];

/** Why a slider's value wants to change. */
export type SliderChangeReason =
  | "track-press"
  | "drag"
  | "step-key"
  | "accessibility-adjust"
  | "reset"
  | "imperative";

/** What `onChange` receives after the value. */
export type SliderChangeDetails = ChangeDetails<SliderChangeReason> & {
  /** The thumb that moved, or null when the whole value changed, as on a form reset. */
  readonly thumb: number | null;
};

/** What `onCommit` receives after the value. */
export type SliderCommitDetails = {
  readonly reason: SliderChangeReason;
  readonly event?: unknown;
  readonly source: ChangeSource;
  /** The thumb that moved. */
  readonly thumb: number | null;
};

/** How values read: `Intl.NumberFormat` options, or a function of the value. */
export type SliderFormat = Intl.NumberFormatOptions | ((value: number) => string);

export type PrimitiveSliderOptions = {
  min?: number;
  /** The highest value. When the steps from `min` miss it, the highest step below it is the end. */
  max?: number;
  /** How far one step moves, from `min`. */
  step?: number;
  /** How far Page Up, Page Down and Shift with an arrow move. Ten steps when absent. */
  largeStep?: number;
  /** How many steps apart neighbouring thumbs stay. */
  minStepsBetweenThumbs?: number;
  /** The host's value. A present value makes the slider controlled. */
  value?: SliderValue;
  /** Starting value when the host does not control it. A form reset returns to it. */
  defaultValue?: SliderValue;
  /** Thumbs can't be focused or moved, and nothing is submitted. */
  disabled?: boolean;
  /** Keeps the thumbs focusable and submitted but refuses every value change. */
  readOnly?: boolean;
  /** Marks the slider invalid for stylesheets and assistive technology. */
  invalid?: boolean;
  /** Marks it required. A slider always has a value, so it never blocks a form. */
  required?: boolean;
  orientation?: "horizontal" | "vertical";
  /** Accessible name: a single thumb's, or a range's group. Becomes aria-label. */
  label?: string;
  /** Id of the element that names a single thumb, or a range's group. */
  labelledBy?: string;
  /** Form field name: the number, or a range as `"start/end"`. */
  name?: string;
  /** The id of a form elsewhere in the page that the hidden input joins. */
  form?: string;
  /** How values read for screen readers and the value part. */
  format?: SliderFormat;
  /** The locale values are formatted in. The page's language when absent, English on the server. */
  locale?: string;
  /** The id the first thumb's input takes, like the id a field's label points at. */
  inputId?: string;
  /** The adapter's stable seed for the thumbs' input ids. */
  idSeed?: string;
  /** Every step of a drag or a key. `details.cancel()` keeps the current value. */
  // Methods, so a handler typed for one shape, like `(value: number) => void`, fits.
  onChange?(value: SliderValue, details: SliderChangeDetails): void;
  /** Once an interaction that changed the value ends. For saving. */
  onCommit?(value: SliderValue, details: SliderCommitDetails): void;
};

export type PrimitiveSliderState = {
  /** The value the primitive holds; a controlled host's raw value lives here. */
  value: SliderValue;
  /** What a form reset returns to. */
  initial: SliderValue;
  /** The thumb being dragged. */
  active: number | null;
  /** The thumb that moved last, drawn above the others. */
  last: number | null;
  disabled: boolean;
  readOnly: boolean;
  invalid: boolean;
  required: boolean;
  orientation: "horizontal" | "vertical";
  /** The page's language, read once the root binds. */
  pageLocale: string | null;
  /** The prefix of the thumbs' input ids. */
  baseId: string;
};

/** Options for a write through the api. */
export type SliderSetOptions = {
  readonly reason?: SliderChangeReason;
  readonly event?: unknown;
};

/** Where a press landed: the value under it and the thumb it was on, if any. */
export type SliderPress = {
  readonly value: number;
  readonly thumb: number | null;
  readonly event?: unknown;
};

/** A key on a thumb's input, with the facts the binding read. */
export type SliderKey = {
  readonly key: string;
  readonly shiftKey?: boolean;
  readonly rtl?: boolean;
  readonly event?: unknown;
};

export type PrimitiveSliderApi = {
  /** The value in effect, controlled prop included. */
  readonly value: SliderValue;
  /** Whether a thumb is being dragged. */
  readonly dragging: boolean;
  getValue(): SliderValue;
  /** Sets the value as a user would: clamped, snapped and sorted. Returns whether it changed. */
  setValue(value: SliderValue, options?: SliderSetOptions): boolean;
  /** Whether the slider refuses every change: disabled or read-only. */
  locked(): boolean;
  /** A press: on a thumb, which keeps its offset from the press, or on the
   * track, which moves the nearest thumb there. Returns the thumb that takes
   * focus and whether the value changed. */
  begin(press: SliderPress): { readonly focus: number; readonly changed: boolean };
  /** The pointer moved during a press. Returns the thumb to focus, when a
   * stack just picked one, and whether the value changed. */
  move(value: number, event?: unknown): { readonly focus: number | null; readonly changed: boolean };
  /** The press ended. Returns whether it committed a change. */
  end(event?: unknown): boolean;
  /** A key on the thumb at `index`. Returns whether the key belongs to the slider and whether the value changed. */
  keyDown(index: number, key: SliderKey): { readonly handled: boolean; readonly changed: boolean };
  /** The key came up, or focus left with it down. Returns whether it committed a change. */
  commitKeys(event?: unknown): boolean;
  /** A screen reader set the thumb's native input. It commits at once. */
  adjust(index: number, value: number, event?: unknown): void;
  /** Returns to the default value, as a form reset does. */
  reset(): void;
  /** What the form submits: the number, or `"start/end"` for a range. */
  submitted(): string;
  /** Where the thumb at `index` may go. */
  limits(index: number): { readonly lower: number; readonly upper: number };
  /** The value of the thumb at `index`. */
  thumbValue(index: number): number;
  /** The page's language, for formatting without a `locale`. */
  setPageLocale(locale: string | null): void;
};

const listOf = (value: SliderValue): readonly number[] => (Array.isArray(value) ? value : [value]);

/** A list back in the shape the host gave, so a single slider reports a number. */
const shapedLike = (values: readonly number[], like: SliderValue): SliderValue =>
  Array.isArray(like) ? values.slice() : (values[0] ?? 0);

/** Values from outside, clamped and sorted for drawing. A controlled value is not rewritten. */
function normalized(value: SliderValue, options: PrimitiveSliderOptions): SliderValue {
  const { min, max } = sliderRange(options);
  if (Array.isArray(value)) {
    return value.map((item) => clamp(Number.isFinite(item) ? item : min, min, max)).sort((a, b) => a - b);
  }
  return clamp(Number.isFinite(value) ? value : min, min, max);
}

/** The values the slider shows. */
function valuesIn(state: PrimitiveSliderState, options: PrimitiveSliderOptions): readonly number[] {
  return listOf(normalized(state.value, options));
}

function sameValues(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
}

function isRange(state: PrimitiveSliderState): boolean {
  return Array.isArray(state.value) && state.value.length > 1;
}

/** Formats one value: Intl options show at least the step's decimals, so a
 * step of 0.001 never reads as 0. */
export function formatSliderValue(
  value: number,
  state: Pick<PrimitiveSliderState, "pageLocale">,
  options: PrimitiveSliderOptions,
): string {
  const format = options.format;
  if (typeof format === "function") {
    return format(value);
  }
  const locale = options.locale ?? state.pageLocale ?? "en-US";
  const places = decimalsOf(sliderRange(options).step);
  const intl: Intl.NumberFormatOptions = { ...format };
  if (intl.minimumFractionDigits === undefined && intl.maximumFractionDigits === undefined && places > 0) {
    intl.minimumFractionDigits = places;
    intl.maximumFractionDigits = places;
  }
  return formatNumber(value, { ...intl, locale });
}

/** What the form submits. */
function submittedOf(state: PrimitiveSliderState, options: PrimitiveSliderOptions): string {
  return Array.isArray(state.value)
    ? joinRange(valuesIn(state, options))
    : String(valuesIn(state, options)[0] ?? 0);
}

/** The id of a thumb's input. The first may take the field's, even in a range,
 * since a label's `for` can only point at a labelable element. */
function inputId(state: PrimitiveSliderState, options: PrimitiveSliderOptions, index: number): string {
  return index === 0 && !blank(options.inputId) ? (options.inputId ?? "") : `${state.baseId}-thumb-${String(index)}`;
}

function blank(value: string | undefined): boolean {
  return value === undefined || value === "";
}

function flags(state: PrimitiveSliderState): Record<string, AttrValue> {
  return {
    "data-orientation": state.orientation,
    "data-disabled": state.disabled ? "" : undefined,
    "data-readonly": state.readOnly ? "" : undefined,
    "data-required": state.required ? "" : undefined,
    "data-invalid": state.invalid ? "" : undefined,
    "data-dragging": state.active !== null ? "" : undefined,
  };
}

function sharedState(state: PrimitiveSliderState) {
  return {
    disabled: state.disabled,
    readOnly: state.readOnly,
    required: state.required,
    invalid: state.invalid,
    dragging: state.active !== null,
    orientation: state.orientation,
  };
}

/** Centered on its value in either writing direction: the insets make a box
 * as wide as the track, centered on the value, and the thumb centers in it. */
function thumbStyle(state: PrimitiveSliderState, index: number, percent: number): string {
  const position = state.orientation === "vertical"
    ? `bottom: ${String(percent)}%; left: 50%; translate: -50% 50%;`
    : `inset-inline: calc(${String(percent)}% - 50%) calc(50% - ${String(percent)}%); margin-inline: auto; justify-self: center; top: 50%; translate: 0 -50%;`;
  const layer = state.active === index ? " z-index: 2;" : state.last === index ? " z-index: 1;" : "";
  return `position: absolute; ${position}${layer} --slider-thumb-position: ${String(percent)}%;`;
}

/** From the start to a single thumb, or between a range's first and last thumbs. */
function fillStyle(state: PrimitiveSliderState, options: PrimitiveSliderOptions): string {
  const range = sliderRange(options);
  const values = valuesIn(state, options);
  const start = values.length > 1 ? percentAlong(values[0] ?? range.min, range) : 0;
  const end = percentAlong(values[values.length - 1] ?? range.min, range);
  const size = Math.round((end - start) * 1e4) / 1e4;
  return state.orientation === "vertical"
    ? `position: absolute; left: 0; right: 0; bottom: ${String(start)}%; height: ${String(size)}%; --slider-indicator-start: ${String(start)}%; --slider-indicator-size: ${String(size)}%;`
    : `position: absolute; top: 0; bottom: 0; inset-inline-start: ${String(start)}%; width: ${String(size)}%; --slider-indicator-start: ${String(start)}%; --slider-indicator-size: ${String(size)}%;`;
}

// Invisible, but the thumb's size, so a screen reader's focus ring matches it.
const THUMB_INPUT_STYLE =
  "position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; padding: 0; border: 0; opacity: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap;";

type Gesture = {
  /** Null while a press on stacked thumbs waits for the first move to pick one. */
  index: number | null;
  stack: readonly number[];
  /** How far from its thumb's value the press was, so the thumb stays under the pointer. */
  offset: number;
  start: readonly number[];
  reason: SliderChangeReason;
  event: unknown;
};

export const sliderPrimitive = definePrimitive<
  PrimitiveSliderOptions,
  PrimitiveSliderState,
  PrimitiveSliderApi
>({
  name: "slider",
  defaults: {
    min: 0,
    max: 100,
    step: 1,
    minStepsBetweenThumbs: 0,
    disabled: false,
    readOnly: false,
    invalid: false,
    required: false,
    orientation: "horizontal",
    label: "",
    labelledBy: "",
    name: "",
    form: "",
    inputId: "",
    idSeed: "",
  },
  options: {
    min: "number",
    max: "number",
    step: "number",
    largeStep: "number",
    minStepsBetweenThumbs: "number",
    value: "value",
    defaultValue: "value",
    disabled: "boolean",
    readOnly: "boolean",
    invalid: "boolean",
    required: "boolean",
    orientation: "string",
    label: "string",
    labelledBy: "string",
    name: "string",
    form: "string",
    format: "value",
    locale: "string",
    inputId: "string",
    idSeed: "id",
    onChange: "callback",
    onCommit: "callback",
  },
  controlled: ["value"],
  state: (options) => {
    const start = normalized(options.value ?? options.defaultValue ?? options.min ?? 0, options);
    return {
      value: start,
      initial: normalized(options.defaultValue ?? start, options),
      active: null,
      last: null,
      disabled: options.disabled === true,
      readOnly: options.readOnly === true,
      invalid: options.invalid === true,
      required: options.required === true,
      orientation: options.orientation === "vertical" ? "vertical" : "horizontal",
      pageLocale: null,
      baseId: generateId("slider", options.idSeed),
    };
  },
  sync: (options, state) => {
    const initial = options.defaultValue === undefined ? state.initial : normalized(options.defaultValue, options);
    return {
      disabled: options.disabled === true,
      readOnly: options.readOnly === true,
      invalid: options.invalid === true,
      required: options.required === true,
      orientation: options.orientation === "vertical" ? "vertical" : "horizontal",
      // Like `defaultChecked`, a new default changes what a reset returns to. The
      // same numbers keep the same array, so a host's fresh literal is no change.
      initial:
        Array.isArray(initial) === Array.isArray(state.initial) && sameValues(listOf(initial), listOf(state.initial))
          ? state.initial
          : initial,
    };
  },
  api: ({ get, set, options, emit, subscribe }) => {
    let gesture: Gesture | undefined;
    // Keys commit when they come up, so holding one commits once.
    let keys: { start: readonly number[]; thumb: number; event: unknown } | undefined;

    const range = (): SliderRange => sliderRange(options());
    const values = (): readonly number[] => valuesIn(get(), options());
    const locked = (): boolean => get().disabled || get().readOnly;

    /** Proposes the next values. The host may cancel; a controlled slider waits for its prop. */
    const change = (
      next: readonly number[],
      reason: SliderChangeReason,
      event: unknown,
      thumb: number | null,
    ): boolean => {
      if (sameValues(next, values())) {
        return false;
      }
      const shaped = shapedLike(next, get().value);
      const details = Object.assign(
        createDetails<SliderChangeReason>({ reason, ...(event === undefined ? {} : { event }) }),
        { thumb },
      );
      // The details object keeps its `canceled` getter, so it is extended in place.
      emit("onChange", shaped, details as SliderChangeDetails);
      if (details.canceled) {
        return false;
      }
      set({ value: shaped, ...(thumb === null ? {} : { last: thumb }) });
      return true;
    };

    const commit = (start: readonly number[], reason: SliderChangeReason, event: unknown, thumb: number | null): boolean => {
      const now = values();
      if (sameValues(start, now)) {
        return false;
      }
      emit("onCommit", shapedLike(now, get().value), {
        reason,
        ...(event === undefined ? {} : { event }),
        source: resolveSource(event),
        thumb,
      });
      return true;
    };

    const writeAll = (value: SliderValue, reason: SliderChangeReason, event: unknown): boolean => {
      const settled = settleValues(listOf(normalized(value, options())), range());
      return change(settled, reason, event, null);
    };

    const endGesture = (event?: unknown): boolean => {
      const ended = gesture;
      gesture = undefined;
      if (get().active !== null) {
        set({ active: null });
      }
      return ended === undefined ? false : commit(ended.start, ended.reason, event, ended.index);
    };

    // Disabling it or making it read-only mid-drag ends the drag.
    subscribe(() => {
      if (gesture !== undefined && locked()) {
        endGesture();
      }
    });

    return {
      get value() {
        return shapedLike(values(), get().value);
      },
      get dragging() {
        return get().active !== null;
      },
      getValue() {
        return shapedLike(values(), get().value);
      },
      setValue(value, setOptions = {}) {
        if (locked()) {
          return false;
        }
        return writeAll(value, setOptions.reason ?? "imperative", setOptions.event);
      },
      locked,
      begin(press) {
        const start = values();
        let index: number | null;
        let stack: readonly number[];
        let offset = 0;
        let changed = false;
        if (press.thumb !== null && press.thumb < start.length) {
          stack = stackOf(start, press.thumb);
          index = stack.length > 1 ? null : press.thumb;
          offset = press.value - (start[press.thumb] ?? 0);
        } else {
          ({ index, stack } = thumbForPress(start, press.value));
          if (index !== null) {
            changed = change(placeThumb(start, index, press.value, range()), "track-press", press.event, index);
          }
        }
        const focus = index ?? stack[0] ?? 0;
        gesture = { index, stack, offset, start, reason: "track-press", event: press.event };
        set({ active: focus });
        return { focus, changed };
      },
      move(value, event) {
        if (gesture === undefined) {
          return { focus: null, changed: false };
        }
        const target = value - gesture.offset;
        let focus: number | null = null;
        if (gesture.index === null) {
          // Stacked thumbs: the first move's direction picks one.
          const direction = Math.sign(target - (values()[gesture.stack[0] ?? 0] ?? 0));
          if (direction === 0) {
            return { focus: null, changed: false };
          }
          gesture.index = thumbForDirection(gesture.stack, direction);
          focus = gesture.index;
          set({ active: gesture.index });
        }
        const changed = change(placeThumb(values(), gesture.index, target, range()), "drag", event, gesture.index);
        if (changed) {
          gesture.reason = "drag";
          gesture.event = event;
        }
        return { focus, changed };
      },
      end(event) {
        return endGesture(event);
      },
      keyDown(index, key) {
        if (get().disabled) {
          return { handled: false, changed: false };
        }
        const current = values();
        const target = keyTarget(
          { key: key.key, shiftKey: key.shiftKey === true, rtl: key.rtl === true, orientation: get().orientation },
          current[index] ?? range().min,
          thumbLimits(current, index, range()),
          range(),
        );
        if (target === null) {
          return { handled: false, changed: false };
        }
        if (get().readOnly) {
          return { handled: true, changed: false };
        }
        keys ??= { start: current, thumb: index, event: key.event };
        keys.event = key.event;
        const changed = change(placeThumb(current, index, target, range()), "step-key", key.event, index);
        return { handled: true, changed };
      },
      commitKeys(event) {
        if (keys === undefined) {
          return false;
        }
        const { start, thumb, event: last } = keys;
        keys = undefined;
        return commit(start, "step-key", event ?? last, thumb);
      },
      adjust(index, value, event) {
        if (locked() || !Number.isFinite(value)) {
          return;
        }
        const start = values();
        change(placeThumb(start, index, value, range()), "accessibility-adjust", event, index);
        commit(start, "accessibility-adjust", event, index);
      },
      reset() {
        if (options().value !== undefined) {
          return;
        }
        writeAll(get().initial, "reset", undefined);
      },
      submitted() {
        return submittedOf(get(), options());
      },
      limits(index) {
        return thumbLimits(values(), index, range());
      },
      thumbValue(index) {
        return values()[index] ?? range().min;
      },
      setPageLocale(locale) {
        if (get().pageLocale !== locale) {
          set({ pageLocale: locale });
        }
      },
    };
  },
  slots: () => {
    const thumbIndex = (address: { index?: number }): number => address.index ?? 0;
    const thumbValueOf = (state: PrimitiveSliderState, options: PrimitiveSliderOptions, index: number): number =>
      valuesIn(state, options)[index] ?? sliderRange(options).min;

    return {
      root: {
        tag: "div",
        role: "group",
        bind: (el, ctx) => bindSliderRoot(el, ctx),
        selects: (state, options) => [
          ...valuesIn(state, options),
          state.active,
          state.orientation,
          state.disabled,
          state.readOnly,
          state.required,
          state.invalid,
          options.label,
          options.labelledBy,
        ],
        state: (state, options) => ({
          value: shapedLike(valuesIn(state, options), state.value),
          ...sharedState(state),
        }),
        attrs: (state, options): Record<string, AttrValue> => {
          // A single thumb is the control and carries the name; a range's group does.
          const range = isRange(state);
          return {
            role: "group",
            "data-slot": "slider",
            "aria-label": range && !blank(options.label) ? options.label : undefined,
            "aria-labelledby": range && !blank(options.labelledBy) ? options.labelledBy : undefined,
            ...flags(state),
          };
        },
      },
      control: {
        tag: "div",
        bind: (el, ctx) => bindSliderControl(el, ctx),
        selects: (state) => [state.active, state.orientation, state.disabled, state.readOnly, state.required, state.invalid],
        state: (state, options) => ({
          value: shapedLike(valuesIn(state, options), state.value),
          ...sharedState(state),
        }),
        attrs: (state): Record<string, AttrValue> => ({
          "data-slot": "slider-control",
          "data-part": "control",
          ...flags(state),
          style: "touch-action: none;",
        }),
      },
      track: {
        tag: "div",
        selects: (state) => [state.active, state.orientation, state.disabled, state.readOnly, state.required, state.invalid],
        state: (state, options) => ({
          value: shapedLike(valuesIn(state, options), state.value),
          ...sharedState(state),
        }),
        attrs: (state): Record<string, AttrValue> => ({
          "data-slot": "slider-track",
          "data-part": "track",
          ...flags(state),
          style: "position: relative;",
        }),
      },
      fill: {
        tag: "div",
        selects: (state, options) => [
          ...valuesIn(state, options),
          state.active,
          state.orientation,
          state.disabled,
          state.readOnly,
          options.min,
          options.max,
        ],
        state: (state, options) => ({
          value: shapedLike(valuesIn(state, options), state.value),
          ...sharedState(state),
        }),
        attrs: (state, options): Record<string, AttrValue> => ({
          "data-slot": "slider-indicator",
          "data-part": "fill",
          ...flags(state),
          style: fillStyle(state, options),
        }),
      },
      thumb: {
        tag: "div",
        selects: (state, options, address) => {
          const index = thumbIndex(address);
          return [
            thumbValueOf(state, options, index),
            state.active === index,
            state.last === index,
            state.active !== null,
            state.orientation,
            state.disabled,
            state.readOnly,
            options.min,
            options.max,
          ];
        },
        state: (state, options, address) => {
          const index = thumbIndex(address);
          const value = thumbValueOf(state, options, index);
          return {
            ...sharedState(state),
            index,
            thumbValue: value,
            percent: percentAlong(value, sliderRange(options)),
          };
        },
        attrs: (state, options, address): Record<string, AttrValue> => {
          const index = thumbIndex(address);
          const percent = percentAlong(thumbValueOf(state, options, index), sliderRange(options));
          return {
            "data-slot": "slider-thumb",
            "data-part": "thumb",
            "data-index": index,
            ...flags(state),
            "data-dragging": state.active === index ? "" : undefined,
            style: thumbStyle(state, index, percent),
          };
        },
      },
      "thumb-input": {
        tag: "input",
        bind: (el, ctx) => bindSliderThumbInput(el as HTMLInputElement, ctx),
        on: (_state, _options, ctx, address) => sliderThumbInputListeners(ctx.api, thumbIndex(address)),
        selects: (state, options, address) => {
          const index = thumbIndex(address);
          const values = valuesIn(state, options);
          return [
            values[index - 1],
            values[index],
            values[index + 1],
            values.length,
            state.orientation,
            state.disabled,
            state.readOnly,
            state.invalid,
            state.required,
            state.pageLocale,
            options.label,
            options.labelledBy,
            options.locale,
            options.format,
            options.min,
            options.max,
            options.step,
            options.minStepsBetweenThumbs,
            options.inputId,
          ];
        },
        state: (state, options, address) => {
          const index = thumbIndex(address);
          return { ...sharedState(state), index, thumbValue: thumbValueOf(state, options, index) };
        },
        attrs: (state, options, address): Record<string, AttrValue> => {
          const index = thumbIndex(address);
          const values = valuesIn(state, options);
          const value = values[index] ?? sliderRange(options).min;
          const { lower, upper } = limitsBetween(
            index > 0 ? values[index - 1] : undefined,
            values[index + 1],
            sliderRange(options),
          );
          const single = !isRange(state);
          return {
            type: "range",
            id: inputId(state, options, index),
            min: lower,
            max: upper,
            step: sliderRange(options).step,
            value: String(value),
            "aria-valuetext": formatSliderValue(value, state, options),
            "aria-orientation": state.orientation,
            "aria-label": single && !blank(options.label) ? options.label : undefined,
            "aria-labelledby": single && !blank(options.labelledBy) ? options.labelledBy : undefined,
            // A native range ignores `readonly`, so only its role says it.
            "aria-readonly": state.readOnly ? "true" : undefined,
            "aria-invalid": state.invalid ? "true" : undefined,
            disabled: state.disabled,
            "data-slot": "slider-thumb-input",
            "data-part": "thumb-input",
            "data-index": index,
            "data-disabled": state.disabled ? "" : undefined,
            "data-readonly": state.readOnly ? "" : undefined,
            style: THUMB_INPUT_STYLE,
          };
        },
      },
      // The formatted value. Each thumb already says its value, so the output
      // is never announced on its own.
      value: {
        tag: "output",
        selects: (state, options) => [
          ...valuesIn(state, options),
          state.pageLocale,
          state.active,
          state.orientation,
          state.disabled,
          options.locale,
          options.format,
          options.inputId,
        ],
        state: (state, options) => {
          const values = valuesIn(state, options);
          return {
            value: shapedLike(values, state.value),
            ...sharedState(state),
            text: values.map((value) => formatSliderValue(value, state, options)).join(" – "),
          };
        },
        attrs: (state, options): Record<string, AttrValue> => ({
          "data-slot": "slider-value",
          "data-part": "value",
          for: valuesIn(state, options).map((_, index) => inputId(state, options, index)).join(" "),
          "aria-live": "off",
          ...flags(state),
        }),
      },
      input: {
        tag: "input",
        when: (_state, options) => !blank(options.name),
        selects: (state, options) => [options.name, options.form, submittedOf(state, options), state.disabled],
        state: (state, options) => ({ value: submittedOf(state, options), disabled: state.disabled }),
        attrs: (state, options): Record<string, AttrValue> => ({
          type: "hidden",
          name: options.name,
          value: submittedOf(state, options),
          form: blank(options.form) ? undefined : options.form,
          disabled: state.disabled,
          "data-slot": "slider-input",
          "data-part": "input",
        }),
      },
    };
  },
  agent: {
    actions: {
      setValue: { args: { value: "json" } },
    },
    contract: ({ api }) => ({
      state: () => {
        const value = api.value;
        return Array.isArray(value) ? joinRange(value) : String(value);
      },
      restore: (text) => {
        const parsed = parseRange(text);
        if (parsed === null) return false;
        api.setValue(Array.isArray(api.value) ? parsed : (parsed[0] ?? 0));
        return true;
      },
    }),
  },
});

