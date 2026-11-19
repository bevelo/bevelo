// A rating: a slider over a row of stars.
//
// The ARIA is a slider because the interaction is "one number on a scale":
// arrows step it, Home and End jump to the ends, and assistive technology reads
// "3 of 5" rather than five separate buttons. The stars are the visual and
// pointer surface; they carry tabindex=-1 so the row stays a single tab stop,
// which is the part readOnly and disabled agree on — readOnly keeps the stop,
// disabled removes it. A star can still take focus from a click, and Enter and
// Space then act on that star.
//
// Half stars are a property of the value, not of the widget: "2.5" renders two
// filled stars and one half, and a click on the left half of a star produces
// the half value when allowHalf is on.
//
// The number keys are single-key shortcuts, and they stop at 9 by construction:
// "1".."9" set that many stars (capped at max) and "0" clears. That leaves a
// tenth star unreachable by a digit when max is 10 — a two-digit entry would
// need a typeahead buffer and a reset clock, which this widget deliberately does
// not have. The top of the range is still reachable: End jumps to it and ArrowUp
// steps onto it from 9. A rating with max >= 10 is a keyboard slide, not a
// numeric field.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import { formValueCarrier } from "../foundation/forms";
import { clampNumber, roundNumber } from "../foundation/number";
import type { Child } from "../render";

export type RatingStarState = "filled" | "empty" | "half";

/** The number of stars; a fractional or non-finite max never renders partial stars. */
export function ratingStarCount(max: number): number {
  if (!Number.isFinite(max)) {
    return 5;
  }
  return clampNumber(Math.floor(max), 1);
}

/** Snaps a raw value into the rating's range, halving it only when allowed. */
export function ratingValue(value: number, max: number, allowHalf: boolean): number {
  const count = ratingStarCount(max);
  if (!Number.isFinite(value)) {
    return 0;
  }
  const clamped = clampNumber(value, 0, count);
  // Half stars are a rounding rule, not a step: round to whole or half units.
  return allowHalf ? roundNumber(clamped * 2, 0) / 2 : roundNumber(clamped, 0);
}

/** The state of one star for the current value. */
export function ratingStarState(
  index: number,
  value: number,
  allowHalf: boolean,
): RatingStarState {
  const filledAt = index + 1;
  if (value >= filledAt) {
    return "filled";
  }
  if (allowHalf && value >= filledAt - 0.5) {
    return "half";
  }
  return "empty";
}

/** The star an "activate" key belongs to when focus is on the slider itself. */
export function ratingStarIndex(value: number, max: number): number {
  const count = ratingStarCount(max);
  return clampNumber(Math.ceil(value) - 1, 0, count - 1);
}

const STAR = "\u2605";

/** The star whose element carries data-index, when the event came from one. */
function starFromTarget(target: EventTarget | null): number | undefined {
  if (!(target instanceof Element)) {
    return undefined;
  }
  const star = target.closest("[data-index]");
  if (!star) {
    return undefined;
  }
  const index = Number(star.getAttribute("data-index"));
  return Number.isInteger(index) && index >= 0 ? index : undefined;
}

export const rating = defineComponent({
  name: "rating",
  props: {
    /** The current value; 0 means unrated. */
    value: prop.number(0),
    max: prop.number(5),
    /** Shows the value but refuses every change. */
    readOnly: prop.boolean(false),
    /** Refuses every change and leaves the tab order. */
    disabled: prop.boolean(false),
    allowHalf: prop.boolean(false),
    /** Accessible name of the slider. */
    label: prop.text("Rating"),
    /** Form field name; when present a hidden input submits the rating. */
    name: prop.text(""),
    /** The new value, after the component accepted it. */
    onChange: prop.fn<(value: number) => void>().aliasedAs("onValueChange"),
  },
  setup({ props, scope, signal }) {
    const start = props.peek();
    const value = signal(ratingValue(start.value, start.max, start.allowHalf));
    // The star a pointer is previewing, or null when none is: the reference's
    // data-highlighted is the previewed prefix of stars, not the chosen value.
    const preview = signal<number | null>(null);
    let lastPropValue = start.value;

    // A host that writes a new value takes control of the next render; every
    // other prop change leaves the user's choice alone.
    scope.effect(() => {
      const p = props();
      if (p.value !== lastPropValue) {
        lastPropValue = p.value;
        value.set(ratingValue(p.value, p.max, p.allowHalf));
      }
    });

    const displayed = (): number => {
      const p = props.peek();
      return ratingValue(value.peek(), p.max, p.allowHalf);
    };

    const change = (next: number): boolean => {
      const p = props.peek();
      if (p.disabled || p.readOnly) {
        return false;
      }
      const settled = ratingValue(next, p.max, p.allowHalf);
      if (settled === displayed()) {
        return false;
      }
      value.set(settled);
      p.onChange?.(settled);
      return true;
    };

    const clickStar = (index: number, event: Event): void => {
      const p = props.peek();
      if (p.disabled || p.readOnly) {
        return;
      }
      let next = index + 1;
      if (p.allowHalf && event.currentTarget instanceof HTMLElement) {
        const target = event.currentTarget;
        const rect = target.getBoundingClientRect();
        // jsdom has no layout: a zero-width rect means "no half to read", so
        // the click falls back to the whole star instead of always halving.
        if (rect.width > 0) {
          const offset = (event instanceof MouseEvent ? event.clientX : rect.left) - rect.left;
          next = index + (offset < rect.width / 2 ? 0.5 : 1);
        }
      }
      change(next);
    };

    const onKeyDown = (event: Event): void => {
      if (!(event instanceof KeyboardEvent)) {
        return;
      }
      const p = props.peek();
      if (p.disabled) {
        return;
      }
      const current = displayed();
      const step = p.allowHalf ? 0.5 : 1;
      const key = event.key;
      let next: number;
      if (key === "ArrowRight" || key === "ArrowUp") {
        next = current + step;
      } else if (key === "ArrowLeft" || key === "ArrowDown") {
        next = current - step;
      } else if (key === "Home") {
        // The minimum is 0, not 1: Home clears the rating, which is also what
        // one more decrement from a single star does.
        next = 0;
      } else if (key === "End") {
        next = ratingStarCount(p.max);
      } else if (key === "Enter" || key === " " || key === "Spacebar") {
        const index = starFromTarget(event.target) ?? ratingStarIndex(current, p.max);
        next = index + 1;
      } else if (key === "0") {
        // The one unambiguous single-digit clear. "0" is not a star, so it
        // cannot mean anything else on a 1..max scale.
        next = 0;
      } else if (/^[1-9]$/u.test(key)) {
        next = Math.min(ratingStarCount(p.max), Number(key));
      } else {
        return;
      }
      // The window must not scroll under the widget for keys it consumes —
      // readOnly still consumes them, it just refuses the value.
      event.preventDefault();
      if (p.readOnly) {
        return;
      }
      change(next);
    };

    return {
      api: {
        get value(): number {
          return displayed();
        },
        setValue(next: number): void {
          change(next);
        },
      },
      agent: {
        // Observation records aria-valuetext ("1 of 5"), not the bare number:
        // state() must speak the same string or every undo reads as drifted.
        state: () => `${displayed()} of ${ratingStarCount(props.peek().max)}`,
        restore(value) {
          const next = Number.parseFloat(value);
          if (!Number.isFinite(next)) {
            return false;
          }
          return change(next);
        },
      },
      view() {
        const p = props();
        const count = ratingStarCount(p.max);
        const current = ratingValue(value(), p.max, p.allowHalf);
        const previewIndex = preview();
        const carrier = formValueCarrier({
          name: p.name,
          type: "hidden",
          value: current === 0 ? "" : String(current),
          disabled: p.disabled,
          slot: "rating-input",
        });
        const stars: Child[] = [];

        for (let index = 0; index < count; index += 1) {
          const state = ratingStarState(index, current, p.allowHalf);
          const name = `${index + 1} of ${count}`;
          if (p.readOnly) {
            // The slider already announces the value; the stars are its
            // picture, so they carry no role and no focus.
            stars.push({
              tag: "span",
              key: `star:${index}`,
              attrs: {
                "data-part": "star",
                "data-slot": "rating-item",
                "data-index": index,
                "data-state": state,
                "data-highlighted": previewIndex !== null && index <= previewIndex ? "" : undefined,
                "aria-hidden": "true",
              },
              children: [STAR],
            });
            continue;
          }
          stars.push({
            tag: "button",
            key: `star:${index}`,
            attrs: {
              type: "button",
              "data-part": "star",
              "data-slot": "rating-item",
              "data-index": index,
              "data-state": state,
              "data-highlighted": previewIndex !== null && index <= previewIndex ? "" : undefined,
              // Not a tab stop of its own: the slider is the tab stop, and the
              // stars are reached with the arrows or the pointer.
              tabindex: -1,
              "aria-label": name,
              disabled: p.disabled ? true : undefined,
            },
            on: { click: (event) => clickStar(index, event) },
            children: [STAR],
          });
        }

        return {
          tag: "div",
          attrs: {
            role: "slider",
            "aria-valuemin": 0,
            "aria-valuemax": count,
            "aria-valuenow": current,
            "aria-valuetext": `${current} of ${count}`,
            "aria-orientation": "horizontal",
            "aria-label": p.label === "" ? undefined : p.label,
            "aria-readonly": p.readOnly ? "true" : undefined,
            "aria-disabled": p.disabled ? "true" : undefined,
            tabindex: p.disabled ? undefined : 0,
            "data-part": "rating",
            "data-slot": "rating",
            "data-value": current,
            "data-max": count,
            "data-state": p.disabled ? "disabled" : p.readOnly ? "readonly" : "idle",
            "data-disabled": p.disabled ? "" : undefined,
            "data-readonly": p.readOnly ? "" : undefined,
            "data-allow-half": p.allowHalf ? "" : undefined,
          },
          on: {
            keydown: onKeyDown,
            // A pointer previews the score it would set; the highlight is every
            // star up to the one under it, cleared when the pointer leaves.
            pointermove: (event) => {
              if (!(event instanceof PointerEvent) || event.pointerType === "touch") {
                return;
              }
              const p = props.peek();
              if (p.disabled || p.readOnly) {
                return;
              }
              const target = event.target;
              if (!(target instanceof Element)) {
                return;
              }
              const star = target.closest("[data-index]");
              const index = star?.getAttribute("data-index");
              if (index === null || index === undefined) {
                return;
              }
              preview.set(Number(index));
            },
            pointerleave: () => preview.set(null),
          },
          children: [
            ...stars,
            ...(carrier === null
              ? []
              : [{ tag: "input", attrs: { ...carrier, "data-part": "input" } }]),
          ],
        };
      },
    };
  },
});
