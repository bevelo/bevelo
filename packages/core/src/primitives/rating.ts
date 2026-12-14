// A rating on the headless kernel: a slider over a row of stars.
//
// The ARIA is a slider because the interaction is "one number on a scale":
// arrows step it, Home and End jump to the ends, and assistive technology reads
// "3 of 5" rather than five separate buttons. The stars are the visual and
// pointer surface; they carry tabindex=-1 so the row stays a single tab stop,
// which is the part `readOnly` and `disabled` agree on — readOnly keeps the
// stop, disabled removes it.
//
// The maths is pure functions (`ratingStarCount`, `ratingValue`,
// `ratingStarState`, `ratingStarIndex`), so a star's state and the announced
// value come from one definition.
//
// `value` is a hybrid, not a React-controlled field: a host write takes over the
// next render, while a user's click writes the primitive's own copy and reports
// it. The kernel's controlled latch would refuse those local writes, so the
// field is deliberately not declared controlled; `sync` only resets the copy
// when the host's prop actually differs from the last one it saw.
//
// Half stars are a property of the value, not of the widget: "2.5" renders two
// filled stars and one half, and a click on the left half of a star produces the
// half value when `allowHalf` is on. The star the pointer previews is state, and
// the highlight is every star up to it.
//
// Parts: root (role=slider, the keyboard and preview listeners), star (one per
// star, addressed by index) and input (the hidden form carrier). The star's tag
// is "button"; a `readOnly` rating's adapter renders it as a span, because the
// slider already announces the value and a read-only star is its picture.
//
// @stable

import {
  bindRatingRoot,
  ratingStarFractionProbe,
  ratingStarIndexProbe,
} from "../bindings/media-range-behavior";
import { inputKey, preventInputDefault } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import { formValueCarrier } from "../foundation/forms";
import {
  ratingStarCount,
  ratingStarIndex,
  ratingStarState,
  ratingValue,
} from "./rating-logic";

export type PrimitiveRatingOptions = {
  /** The current value; 0 means unrated. */
  value?: number;
  max?: number;
  /** Shows the value but refuses every change. */
  readOnly?: boolean;
  /** Refuses every change and leaves the tab order. */
  disabled?: boolean;
  allowHalf?: boolean;
  /** Accessible name of the slider. */
  label?: string;
  /** Form field name; when present a hidden input submits the rating. */
  name?: string;
  /** Adapter-owned probe for the star index an opaque input happened on. */
  starIndexForInput?: (input: unknown) => number | undefined;
  /** Adapter-owned probe for a press position inside one star, as a 0..1 fraction. */
  starFractionForPress?: (input: unknown, index: number) => number | undefined;
  /** The new value, after the component accepted it. */
  onChange?: (value: number) => void;
};

export type PrimitiveRatingState = {
  /** The primitive's copy of the value, unsnapped; reads settle it. */
  value: number;
  /** The host value `value` was last synced from, so only a real prop change
   * takes over the user's choice. */
  lastValue: number;
  /** The star a pointer previews, or null when none is. */
  preview: number | null;
};

export type PrimitiveRatingApi = {
  /** The value in effect, snapped to the half or whole star grid. */
  readonly value: number;
  /** The star a pointer previews, or null. */
  readonly previewed: number | null;
  /** Sets the value the way a click does: refused by disabled and readOnly. */
  setValue(value: number): void;
  /** Previews a star (or clears the preview with null). */
  preview(index: number | null): void;
};

export const ratingPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveRatingOptions,
  PrimitiveRatingState,
  PrimitiveRatingApi
>({
  name: "rating",
  defaults: {
    value: 0,
    max: 5,
    readOnly: false,
    disabled: false,
    allowHalf: false,
    label: "Rating",
    name: "",
  },
  options: {
    value: "number",
    max: "number",
    readOnly: "boolean",
    disabled: "boolean",
    allowHalf: "boolean",
    label: "string",
    name: "string",
    starIndexForInput: "callback",
    starFractionForPress: "callback",
    onChange: "callback",
  },
  state: (options) => ({
    value: ratingValue(options.value ?? 0, options.max ?? 5, options.allowHalf === true),
    lastValue: options.value ?? 0,
    preview: null,
  }),
  // A host write takes over the next render; every other prop change leaves the
  // user's choice alone.
  sync: (options, state) => {
    const next = options.value ?? 0;
    if (next === state.lastValue) {
      return undefined;
    }
    return {
      value: ratingValue(next, options.max ?? 5, options.allowHalf === true),
      lastValue: next,
    };
  },
  api: ({ get, set, options, emit }) => {
    const displayed = (): number =>
      ratingValue(get().value, options().max ?? 5, options().allowHalf === true);

    const change = (next: number): boolean => {
      const current = options();
      if (current.disabled === true || current.readOnly === true) {
        return false;
      }
      const settled = ratingValue(next, current.max ?? 5, current.allowHalf === true);
      if (settled === displayed()) {
        return false;
      }
      set({ value: settled });
      emit("onChange", settled);
      return true;
    };

    return {
      get value() {
        return displayed();
      },
      get previewed() {
        return get().preview;
      },
      setValue(next) {
        change(next);
      },
      preview(index) {
        if (get().preview !== index) {
          set({ preview: index });
        }
      },
    };
  },
  slots: (_state, options) => {
    const count = (): number => ratingStarCount(options.max ?? 5);
    const displayed = (current: PrimitiveRatingState): number =>
      ratingValue(current.value, options.max ?? 5, options.allowHalf === true);
    // How much of a star the score on show covers, 0 to 1: the hovered score
    // while a pointer previews one, the value otherwise.
    const fillOf = (current: PrimitiveRatingState, index: number): number => {
      const shown = current.preview !== null ? current.preview + 1 : displayed(current);
      return Math.min(1, Math.max(0, shown - index));
    };

    return {
      root: {
        tag: "div",
        role: "slider",
        bind: bindRatingRoot,
        selects: (current, opts) => [
          displayed(current),
          count(),
          opts.disabled === true,
          opts.readOnly === true,
          opts.allowHalf === true,
          opts.label,
        ],
        state: (current) => {
          const value = displayed(current);
          return {
            value,
            max: count(),
            state:
              options.disabled === true
                ? "disabled"
                : options.readOnly === true
                  ? "readonly"
                  : "idle",
            disabled: options.disabled === true,
            readOnly: options.readOnly === true,
            allowHalf: options.allowHalf === true,
            preview: current.preview,
          };
        },
        attrs: (current): Record<string, AttrValue> => {
          const value = displayed(current);
          const max = count();
          const disabled = options.disabled === true;
          const readOnly = options.readOnly === true;
          return {
            role: "slider",
            "aria-valuemin": 0,
            "aria-valuemax": max,
            "aria-valuenow": value,
            "aria-valuetext": `${value} of ${max}`,
            "aria-orientation": "horizontal",
            "aria-label":
              options.label === undefined || options.label === "" ? undefined : options.label,
            "aria-readonly": readOnly ? "true" : undefined,
            "aria-disabled": disabled ? "true" : undefined,
            tabindex: disabled ? undefined : 0,
            "data-part": "rating",
            "data-slot": "rating",
            "data-value": value,
            "data-max": max,
            "data-state": disabled ? "disabled" : readOnly ? "readonly" : "idle",
            "data-disabled": disabled ? "" : undefined,
            "data-readonly": readOnly ? "" : undefined,
            "data-allow-half": options.allowHalf === true ? "" : undefined,
          };
        },
        on: (_current, _options, ctx) => ({
          keydown: (event) => {
            const key = inputKey(event);
            if (key === undefined) {
              return;
            }
            const current = ctx.api.value;
            const step = options.allowHalf === true ? 0.5 : 1;
            let next: number;
            if (key === "ArrowRight" || key === "ArrowUp") {
              next = current + step;
            } else if (key === "ArrowLeft" || key === "ArrowDown") {
              next = current - step;
            } else if (key === "Home") {
              // The minimum is 0, not 1: Home clears the rating, which is also
              // what one more decrement from a single star does.
              next = 0;
            } else if (key === "End") {
              next = count();
            } else if (key === "Enter" || key === " " || key === "Spacebar") {
              const index = ratingStarIndexProbe(options, event) ?? ratingStarIndex(current, count());
              next = index + 1;
            } else if (key === "0") {
              // The one unambiguous single-digit clear. "0" is not a star, so it
              // cannot mean anything else on a 1..max scale.
              next = 0;
            } else if (/^[1-9]$/u.test(key)) {
              next = Math.min(count(), Number(key));
            } else {
              return;
            }
            // The window must not scroll under the widget for keys it consumes —
            // readOnly still consumes them, it just refuses the value.
            preventInputDefault(event);
            if (options.readOnly === true) {
              return;
            }
            ctx.api.setValue(next);
          },
          // A pointer previews the score it would set; the highlight is every
          // star up to the one under it, cleared when the pointer leaves.
          pointermove: (event) => {
            const pointerType = (event as { pointerType?: unknown }).pointerType;
            if (pointerType === "touch") {
              return;
            }
            if (options.disabled === true || options.readOnly === true) {
              return;
            }
            const index = ratingStarIndexProbe(options, event);
            if (index !== undefined) {
              ctx.api.preview(index);
            }
          },
          pointerleave: () => {
            ctx.api.preview(null);
          },
        }),
      },
      star: {
        tag: "button",
        when: (_current, _options, at) => at.index !== undefined && at.index < count(),
        selects: (current, opts, at) => {
          const index = at.index ?? 0;
          const value = displayed(current);
          return [
            index < ratingStarCount(opts.max ?? 5),
            ratingStarState(index, value, opts.allowHalf === true),
            current.preview !== null && index <= current.preview,
            fillOf(current, index),
            opts.disabled === true,
            opts.readOnly === true,
          ];
        },
        state: (current, _options, at) => {
          const index = at.index ?? 0;
          const value = displayed(current);
          return {
            index,
            value,
            max: count(),
            state: ratingStarState(index, value, options.allowHalf === true),
            highlighted: current.preview !== null && index <= current.preview,
            disabled: options.disabled === true,
            readOnly: options.readOnly === true,
          };
        },
        attrs: (current, _options, at): Record<string, AttrValue> => {
          const index = at.index ?? 0;
          const value = displayed(current);
          const starState = ratingStarState(index, value, options.allowHalf === true);
          const highlighted = current.preview !== null && index <= current.preview;
          const readOnly = options.readOnly === true;
          const disabled = options.disabled === true;
          const fill = fillOf(current, index);
          return {
            // A read-only star is the slider's picture: no role, no tab stop and
            // no name of its own.
            type: readOnly ? undefined : "button",
            "data-part": "star",
            "data-slot": "rating-item",
            "data-index": index,
            "data-state": starState,
            "data-highlighted": highlighted ? "" : undefined,
            "data-filled": fill === 1 ? "" : undefined,
            "data-partial": fill > 0 && fill < 1 ? "" : undefined,
            style: `--rating-fill: ${String(fill)};`,
            "aria-hidden": readOnly ? "true" : undefined,
            // Not a tab stop of its own: the slider is the tab stop, and the
            // stars are reached with the arrows or the pointer.
            tabindex: readOnly ? undefined : -1,
            "aria-label": readOnly ? undefined : `${index + 1} of ${count()}`,
            disabled: readOnly ? undefined : disabled ? true : undefined,
          };
        },
        on: (_current, _options, ctx, at) => {
          const index = at.index;
          if (index === undefined) {
            return {};
          }
          return {
            click: (event) => {
              if (options.disabled === true || options.readOnly === true) {
                return;
              }
              let next = index + 1;
              if (options.allowHalf === true) {
                const fraction = ratingStarFractionProbe(options, event, index);
                // No trustworthy measurement means there is no half to read, so
                // the click falls back to the whole star instead of always halving.
                if (fraction !== undefined) {
                  next = index + (fraction < 0.5 ? 0.5 : 1);
                }
              }
              ctx.api.setValue(next);
            },
          };
        },
      },
      input: {
        tag: "input",
        when: () => (options.name ?? "") !== "",
        selects: (current, opts) => [
          (opts.name ?? "") !== "",
          displayed(current),
          opts.disabled === true,
        ],
        state: (current) => {
          const value = displayed(current);
          return { value: value === 0 ? "" : String(value), disabled: options.disabled === true };
        },
        attrs: (current): Record<string, AttrValue> => {
          const value = displayed(current);
          const carrier = formValueCarrier({
            name: options.name ?? "",
            type: "hidden",
            value: value === 0 ? "" : String(value),
            disabled: options.disabled === true,
            slot: "rating-input",
          });
          return { ...carrier, "data-part": "input" };
        },
      },
    };
  },
  agent: {
    actions: {
      setValue: { args: { value: "number" } },
    },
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
