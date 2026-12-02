// A slider on the headless kernel: one thumb over a range.
//
// The geometry and the range maths are the legacy component's own functions
// (`snap`, `clamp`, `valueFromPointer`), imported rather than copied so the
// primitive and the view can never report different numbers for the same range.
// A slider is a value, not only a gesture, so it offers both forms: `value`
// (controlled) and `defaultValue` (uncontrolled), with every settled change
// reported through `onChange`.
//
// "Am I dragging" is state, not a flag: a pointermove means something different
// while dragging, the element's attributes say so, and a pointerup ends it. The
// kernel keeps that as `dragging` and the three pointer listeners move it.
//
// The kernel has no element. Pointer input reaches it as plain numbers already
// measured by the adapter: client position, the root's box, the pointer id and
// the writing direction. Keyboard input is a key plus that same direction. The
// primitive answers with the effect the input implies — prevent the default,
// focus the root, capture or release this pointer — and the adapter performs
// those effects on the element it owns.
//
// Parts: root (role=slider), track, fill, thumb and input (the hidden form
// carrier, present only when the host names the field). Track, fill and thumb
// are decorative paint: `aria-hidden` keeps a screen reader off them, since the
// root's role and aria-value* already say everything there is to say.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import { formValueCarrier } from "../foundation/forms";
import { clamp, snap, valueFromPointer } from "./slider-logic";
import { bindSlider } from "../bindings/slider";

export type PrimitiveSliderOptions = {
  min?: number;
  max?: number;
  step?: number;
  /** The host's value. A present value makes the slider controlled. */
  value?: number;
  /** Starting value when the host does not control it. */
  defaultValue?: number;
  disabled?: boolean;
  /** Keeps the thumb focusable and announced but refuses every value change. */
  readOnly?: boolean;
  /** Marks the slider invalid for stylesheets and assistive technology. */
  invalid?: boolean;
  orientation?: "horizontal" | "vertical";
  /** Accessible name for the thumb; becomes aria-label. */
  label?: string;
  /** Id of the host element that names the thumb; becomes aria-labelledby. */
  labelledBy?: string;
  /** Form field name; when present a hidden input submits the value. */
  name?: string;
  /** Reports every settled value; the host owns what follows while controlled. */
  onChange?: (value: number) => void;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: (value: number) => void;
};

export type PrimitiveSliderState = {
  /** The value the primitive holds. A controlled host's raw value may live
   * here unsnapped; every read settles it against the current range. */
  value: number;
  dragging: boolean;
  disabled: boolean;
  readOnly: boolean;
  invalid: boolean;
  orientation: "horizontal" | "vertical";
};

export type PrimitiveSliderApi = {
  /** The value in effect, controlled prop included, settled and clamped. */
  readonly value: number;
  /** Whether a pointer drag is in progress. */
  readonly dragging: boolean;
  /** Settles, clamps and either writes the value or reports it, as a gesture. */
  setValue(value: number): void;
  /** Enters the dragging state; a `readOnly` slider still does this. */
  beginDrag(): void;
  /** Leaves the dragging state. */
  endDrag(): void;
  /** One pointer press, measured by the adapter. */
  pointerDown(input: PrimitiveSliderPointerInput): PrimitiveSliderPointerEffects;
  /** One pointer move, measured by the adapter. */
  pointerMove(input: PrimitiveSliderPointerInput): void;
  /** One pointer release, measured by the adapter. */
  pointerUp(input: PrimitiveSliderPointerInput): PrimitiveSliderPointerEffects;
  /** One key press plus the root's writing direction; true means the key was used. */
  keyDown(input: PrimitiveSliderKeyInput): boolean;
};

/** The rectangle geometry a pointer input needs, without the DOM type. */
export interface PrimitiveSliderRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** Plain pointer facts measured from the adapter-owned root element. */
export interface PrimitiveSliderPointerInput {
  readonly clientX: number;
  readonly clientY: number;
  readonly pointerId: number;
  readonly rect: PrimitiveSliderRect;
  readonly rtl: boolean;
}

/** Plain keyboard facts read from the adapter-owned root element. */
export interface PrimitiveSliderKeyInput {
  readonly key: string;
  readonly rtl: boolean;
}

/** DOM effects the adapter performs after the primitive consumes an input. */
export interface PrimitiveSliderPointerEffects {
  readonly preventDefault: boolean;
  readonly focus: boolean;
  readonly capturePointer: boolean;
  readonly releasePointer: boolean;
}

const PAGE = 10;

function rangeOf(options: PrimitiveSliderOptions): {
  min: number;
  max: number;
  step: number;
  orientation: "horizontal" | "vertical";
} {
  return {
    min: options.min ?? 0,
    max: options.max ?? 100,
    step: options.step ?? 1,
    orientation: options.orientation === "vertical" ? "vertical" : "horizontal",
  };
}

/** Rounds to the step and clamps into the range. */
function settleValue(value: number, options: PrimitiveSliderOptions): number {
  const { min, max, step } = rangeOf(options);
  return clamp(snap(value, min, step), min, max);
}

/** The share of the range the value covers, in hundredths. */
function percentOf(value: number, options: PrimitiveSliderOptions): number {
  const { min, max } = rangeOf(options);
  const span = max - min;
  return span === 0 ? 0 : Math.round(((value - min) / span) * 10000) / 100;
}

const NO_POINTER_EFFECTS: PrimitiveSliderPointerEffects = {
  preventDefault: false,
  focus: false,
  capturePointer: false,
  releasePointer: false,
};

const PRESS_EFFECTS: PrimitiveSliderPointerEffects = {
  preventDefault: true,
  focus: true,
  capturePointer: true,
  releasePointer: false,
};

const RELEASE_EFFECTS: PrimitiveSliderPointerEffects = {
  preventDefault: false,
  focus: false,
  capturePointer: false,
  releasePointer: true,
};

/** The value one measured pointer input points at. */
function valueAtPointer(
  input: PrimitiveSliderPointerInput,
  options: PrimitiveSliderOptions,
): number {
  const { min, max, orientation } = rangeOf(options);
  return valueFromPointer(
    { clientX: input.clientX, clientY: input.clientY },
    input.rect,
    { min, max, orientation, rtl: input.rtl },
  );
}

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
    defaultValue: 0,
    disabled: false,
    readOnly: false,
    invalid: false,
    orientation: "horizontal",
    label: "",
    labelledBy: "",
    name: "",
  },
  options: {
    min: "number",
    max: "number",
    step: "number",
    value: "number",
    defaultValue: "number",
    disabled: "boolean",
    readOnly: "boolean",
    invalid: "boolean",
    orientation: "string",
    label: "string",
    labelledBy: "string",
    name: "string",
    onChange: "callback",
    onValueChange: "callback",
  },
  controlled: ["value"],
  aliasedAs: { onChange: ["onValueChange"] },
  state: (options) => ({
    value: settleValue(options.value ?? options.defaultValue ?? 0, options),
    dragging: false,
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    invalid: options.invalid === true,
    orientation: options.orientation === "vertical" ? "vertical" : "horizontal",
  }),
  sync: (options) => ({
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    invalid: options.invalid === true,
    orientation: options.orientation === "vertical" ? "vertical" : "horizontal",
  }),
  api: ({ get, set, options, emit }) => {
    const effective = (): number => settleValue(options().value ?? get().value, options());

    const beginDrag = (): void => {
      if (!get().dragging) {
        set({ dragging: true });
      }
    };
    const endDrag = (): void => {
      if (get().dragging) {
        set({ dragging: false });
      }
    };

    const settleTo = (next: number): void => {
      const current = options();
      if (current.disabled === true || current.readOnly === true) {
        return;
      }
      const settled = settleValue(next, current);
      // A controlled slider never renders a value the host did not send: the
      // kernel refuses the write (the field is latched) and the report is still
      // emitted, so the host decides whether the thumb moves at all.
      if (current.value === undefined) {
        set({ value: settled });
      }
      emit("onChange", settled);
    };

    return {
      get value() {
        return effective();
      },
      get dragging() {
        return get().dragging;
      },
      setValue(next) {
        settleTo(next);
      },
      beginDrag,
      endDrag,
      pointerDown(input) {
        if (options().disabled === true) {
          return NO_POINTER_EFFECTS;
        }
        beginDrag();
        settleTo(valueAtPointer(input, options()));
        return PRESS_EFFECTS;
      },
      pointerMove(input) {
        if (!get().dragging) {
          return;
        }
        settleTo(valueAtPointer(input, options()));
      },
      pointerUp(input) {
        if (!get().dragging) {
          return NO_POINTER_EFFECTS;
        }
        settleTo(valueAtPointer(input, options()));
        endDrag();
        return RELEASE_EFFECTS;
      },
      keyDown(input) {
        const { step, orientation } = rangeOf(options());
        const vertical = orientation === "vertical";
        // Horizontal arrows follow the reading direction; vertical ones never do.
        const increase = vertical ? "ArrowUp" : input.rtl ? "ArrowLeft" : "ArrowRight";
        const decrease = vertical ? "ArrowDown" : input.rtl ? "ArrowRight" : "ArrowLeft";
        const value = effective();
        if (input.key === increase) {
          settleTo(value + step);
          return true;
        }
        if (input.key === decrease) {
          settleTo(value - step);
          return true;
        }
        if (input.key === "PageUp") {
          settleTo(value + PAGE * step);
          return true;
        }
        if (input.key === "PageDown") {
          settleTo(value - PAGE * step);
          return true;
        }
        if (input.key === "Home") {
          settleTo(rangeOf(options()).min);
          return true;
        }
        if (input.key === "End") {
          settleTo(rangeOf(options()).max);
          return true;
        }
        return false;
      },
    };
  },
  slots: (_state, options) => {
    const effective = (current: PrimitiveSliderState): number =>
      settleValue(options.value ?? current.value, options);
    const share = (current: PrimitiveSliderState): number =>
      percentOf(effective(current), options);

    return {
      root: {
        tag: "div",
        role: "slider",
        bind: (el, ctx) => bindSlider(el, ctx.api),
        selects: (current, opts) => [
          settleValue(opts.value ?? current.value, opts),
          current.dragging,
          current.orientation,
          current.disabled,
          current.readOnly,
          current.invalid,
          opts.min,
          opts.max,
          opts.step,
          opts.label,
          opts.labelledBy,
        ],
        state: (current) => ({
          value: effective(current),
          percent: share(current),
          dragging: current.dragging,
          state: current.dragging ? "dragging" : "idle",
          min: rangeOf(options).min,
          max: rangeOf(options).max,
          step: rangeOf(options).step,
          orientation: current.orientation,
          disabled: current.disabled,
          readOnly: current.readOnly,
          invalid: current.invalid,
        }),
        attrs: (current): Record<string, AttrValue> => {
          const value = effective(current);
          const percent = share(current);
          return {
            role: "slider",
            "data-slot": "slider",
            "aria-valuemin": rangeOf(options).min,
            "aria-valuemax": rangeOf(options).max,
            "aria-valuenow": value,
            "aria-orientation": current.orientation,
            "aria-label": options.label === undefined || options.label === "" ? undefined : options.label,
            "aria-labelledby":
              options.labelledBy === undefined || options.labelledBy === ""
                ? undefined
                : options.labelledBy,
            "aria-disabled": current.disabled ? "true" : undefined,
            "aria-readonly": current.readOnly ? "true" : undefined,
            "aria-invalid": current.invalid ? "true" : undefined,
            tabindex: current.disabled ? undefined : 0,
            "data-state": current.dragging ? "dragging" : "idle",
            "data-orientation": current.orientation,
            "data-disabled": current.disabled ? "" : undefined,
            "data-readonly": current.readOnly ? "" : undefined,
            "data-invalid": current.invalid ? "" : undefined,
            "data-value": value,
            "data-percent": percent,
            style: "touch-action: none;",
          };
        },
      },
      track: {
        tag: "span",
        selects: (current, opts) => [effective(current), rangeOf(opts).min, rangeOf(opts).max],
        state: (current) => ({ value: effective(current), percent: share(current) }),
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "track",
          "data-slot": "slider-track",
          "aria-hidden": "true",
        }),
      },
      fill: {
        tag: "span",
        selects: (current, opts) => [
          percentOf(settleValue(opts.value ?? current.value, opts), opts),
          current.orientation,
        ],
        state: (current) => ({ value: effective(current), percent: share(current) }),
        attrs: (current): Record<string, AttrValue> => {
          const percent = share(current);
          return {
            "data-part": "fill",
            "data-slot": "slider-indicator",
            "aria-hidden": "true",
            "data-percent": percent,
            // The bar's length is the value. Written here rather than derived
            // in CSS with `attr()`, which only became a typed-length feature
            // recently and would leave the fill at zero width on older engines.
            style:
              current.orientation === "vertical"
                ? `height: ${String(percent)}%;`
                : `width: ${String(percent)}%;`,
          };
        },
      },
      thumb: {
        tag: "span",
        selects: (current, opts) => [
          percentOf(settleValue(opts.value ?? current.value, opts), opts),
          current.orientation,
          current.dragging,
        ],
        state: (current) => ({ value: effective(current), percent: share(current), dragging: current.dragging }),
        attrs: (current): Record<string, AttrValue> => {
          const percent = share(current);
          return {
            "data-part": "thumb",
            "data-slot": "slider-thumb",
            "aria-hidden": "true",
            "data-percent": percent,
            "data-dragging": current.dragging ? "" : undefined,
            // The thumb is absolutely positioned from the value.
            // `--slider-thumb-position` is the same number for the tooltip above
            // it, which translates against it.
            style: `position: absolute; --slider-thumb-position: ${String(percent)}%; ${
              current.orientation === "vertical"
                ? `bottom: ${String(percent)}%; left: 50%; translate: -50% 50%;`
                : `inset-inline: calc(${String(percent)}% - 50%) calc(50% - ${String(percent)}%); margin-inline: auto; justify-self: center; top: 50%; translate: 0 -50%;`
            }`,
          };
        },
      },
      input: {
        tag: "input",
        when: () => (options.name ?? "") !== "",
        selects: (current, opts) => [
          (opts.name ?? "") !== "",
          opts.name,
          settleValue(opts.value ?? current.value, opts),
          current.disabled,
        ],
        state: (current) => ({
          value: String(effective(current)),
          disabled: current.disabled,
        }),
        attrs: (current): Record<string, AttrValue> => {
          const carrier = formValueCarrier({
            name: options.name ?? "",
            type: "hidden",
            value: String(effective(current)),
            disabled: current.disabled,
            slot: "slider-input",
          });
          return { ...(carrier ?? {}), "data-part": "input" };
        },
      },
      // The value as text. The component never renders it by default; the
      // reference's composition places it beside the track, so the slot exists
      // for a host that does. It carries no role and no listener.
      value: {
        tag: "span",
        selects: (current, opts) => [settleValue(opts.value ?? current.value, opts), rangeOf(opts).min, rangeOf(opts).max],
        state: (current) => ({ value: effective(current), percent: share(current) }),
        attrs: (): Record<string, AttrValue> => ({ "data-slot": "slider-value" }),
      },
    };
  },
  agent: {
    actions: ["setValue"],
    contract: ({ api }) => ({
      state: () => String(api.value),
      restore: (value) => {
        const next = Number(value);
        if (!Number.isFinite(next)) return false;
        api.setValue(next);
        return true;
      },
    }),
  },
});
