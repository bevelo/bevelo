// A rating as a radio group: one radio per star, or one per part of a star.
//
// "One number on a scale" can be a slider or a radio group, and the two differ
// in what the user can do. A radio group gives every score its own target, so a
// pointer picks a half star without measuring where inside a star it pressed, a
// screen reader reads "4 stars, 4 of 5" rather than a number, and the scores
// submit and reset as native radios do. That is the pattern here, and the whole
// component follows from it: the radios are the controls, the stars are the
// pictures over them, and the group is one tab stop on the checked radio.
//
// The scores are derived from `max` and `step`: a step of 0.5 puts two radios in
// each star, each covering its half, so there is one definition of what scores
// exist (`ratingScores`) and both the keyboard and the pointer walk the same
// list.
//
// What the component owns: the score (controlled when the host passes `value`),
// the roving tab stop, the previewed score a pointer draws, and the movement
// model (arrows step through the scores and select, Home and End move focus,
// Space checks the focused radio and clears it again when `deselectable`).
//
// It does not own focus: focusing an element is DOM, and the kernel has none.
// `focusRequest` counts the moves and the roving binding focuses
// `[role=radio][data-value=<score>]` after the listener returns.
//
// A read-only rating is one image, named by `getValueLabel`: it renders no
// radios at all, so an image holds nothing focusable, while the hidden inputs
// still submit the score. Any score shows then, like an average of 4.2.
//
// Parts: root (the group), item (one per star, with `--rating-fill`), radio (one
// per score) and input (the native radio that submits it).
//
// Internal module: not a public subpath.

import { bindFormCarrier, controlOf, formOf, registerControl, submitImplicitly } from "../bindings/form-carrier";
import { bindRovingGroup, readDirectionForKey } from "../bindings/roving-dom";
import { formValueCarrier } from "../foundation/forms";
import { createDetails } from "../kernel/details";
import { definePrimitive } from "../primitive";
import type { ChangeDetails } from "../kernel/details";
import type { ReadingDirectionProbe } from "../kernel/input";
import type { AttrValue } from "../description";

/** Why a rating's score changed. */
export type RatingRadiosChangeReason =
  | "item-press"
  | "list-navigation"
  | "reset"
  | "imperative";

/** Names a score, for a radio and for a read-only rating. */
export type RatingValueLabel = (value: number, max: number) => string;

/** The keyboard facts a rating key needs. */
interface RatingKeyInput {
  readonly key?: string;
  preventDefault(): void;
}

export type PrimitiveRatingRadiosOptions = {
  /** The score when the host controls it; `null` means no score yet. */
  value?: number | null;
  /** The score an uncontrolled rating starts with, and a form reset returns to. */
  defaultValue?: number | null;
  /** How many stars there are. */
  max?: number;
  /** The smallest change, as a fraction of a star: `0.5` makes half stars. */
  step?: number;
  /** Lets a press on the checked star clear the score. */
  deselectable?: boolean;
  /** Refuses every change, and its stars leave the tab order. */
  disabled?: boolean;
  /** Shows the score as an image that cannot be changed. */
  readOnly?: boolean;
  /** Accessible name of the group. */
  label?: string;
  /** Form field name; with one, each score renders a hidden radio input. */
  name?: string;
  /** Whether the arrows wrap at the ends or stop there. */
  loop?: boolean;
  /** Names a score; by default "1 star" and "N stars". */
  getValueLabel?: RatingValueLabel;
  /** Adapter-owned probe for the reading direction of one keyboard input. */
  directionForKey?: ReadingDirectionProbe;
  /**
   * Reports the next score and why. `details.cancel()` keeps the current one
   * when the rating owns it.
   */
  onChange?: (
    value: number | null,
    details: ChangeDetails<RatingRadiosChangeReason>,
  ) => void;
};

export type PrimitiveRatingRadiosState = {
  /** The score in effect: the host's when controlled, ours otherwise. */
  value: number | null;
  /** The score the user moved the tab stop to, when it is still a score. */
  focus: number | undefined;
  /** Monotonic counter bumped when a key or a press moves the tab stop. */
  focusRequest: number;
  /** The score a pointer previews over the stars, or null while none does. */
  highlighted: number | null;
  disabled: boolean;
  readOnly: boolean;
};

export type PrimitiveRatingRadiosApi = {
  /** The score in effect, or null. */
  value(): number | null;
  /** The score whose radio carries the tab stop. */
  focused(): number | undefined;
  /** The previewed score, or null. */
  highlighted(): number | null;
  /** Checks a score the way a press does: the checked one clears a deselectable rating. */
  check(score: number, event?: unknown): void;
  /** Sets the score, refusing one no radio has. Returns whether it was taken. */
  setValue(
    score: number | null,
    event?: unknown,
    reason?: RatingRadiosChangeReason,
  ): boolean;
  /** Moves the tab stop one score forward or back, and checks it. */
  step(direction: 1 | -1, event?: unknown): void;
  /** Moves the tab stop to the first or last score, without checking it. */
  jump(to: "first" | "last"): void;
  /** Previews a score, or clears the preview with null. */
  highlight(score: number | null): void;
  /** Returns to `defaultValue`, as a form reset does. */
  reset(): void;
};

const DEFAULT_MAX = 5;

/** A score, to the fraction a step can express; 4 places is past every step. */
const settle = (score: number): number => Number(score.toFixed(4));

/** How many radios one star holds. */
function partsPerStar(step: number | undefined): number {
  const size = step === undefined || step <= 0 ? 1 : step;
  return Math.max(1, Math.round(1 / size));
}

/** The scores inside one star, lowest first. `index` counts stars from 0. */
export function ratingStarScores(index: number, step?: number): number[] {
  const parts = partsPerStar(step);
  return Array.from({ length: parts }, (_, part) => settle(index + (part + 1) / parts));
}

/** Every score a rating offers, lowest first. */
export function ratingScores(max?: number, step?: number): number[] {
  const stars = Math.max(0, Math.floor(max ?? DEFAULT_MAX));
  const out: number[] = [];
  for (let index = 0; index < stars; index += 1) {
    out.push(...ratingStarScores(index, step));
  }
  return out;
}

/** How much of a star a score covers, 0 to 1. `index` counts stars from 0. */
export function ratingStarFill(score: number | null, index: number): number {
  return Math.min(1, Math.max(0, settle((score ?? 0) - index)));
}

const defaultValueLabel: RatingValueLabel = (value) =>
  value === 1 ? "1 star" : `${value} stars`;

/**
 * Which radio carries the tab stop: the one the user moved to, then the
 * checked one, then the first. A group always has exactly one tab stop.
 */
function resolveRoving(
  scores: readonly number[],
  focus: number | undefined,
  value: number | null,
): number | undefined {
  if (focus !== undefined && scores.includes(focus)) {
    return focus;
  }
  if (value !== null && scores.includes(value)) {
    return value;
  }
  return scores[0];
}

/** The score a pointer or a press landed on, from the radio under it. */
function scoreOfTarget(event: unknown): number | undefined {
  const target = (event as { target?: unknown }).target;
  if (!(target instanceof Element)) {
    return undefined;
  }
  const radio = target.closest('[role="radio"]');
  const value = radio?.getAttribute("data-value");
  if (value === null || value === undefined) {
    return undefined;
  }
  const score = Number(value);
  return Number.isFinite(score) ? score : undefined;
}

export const ratingRadiosPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveRatingRadiosOptions,
  PrimitiveRatingRadiosState,
  PrimitiveRatingRadiosApi
>({
  name: "rating-radios",
  defaults: {
    defaultValue: null,
    max: DEFAULT_MAX,
    step: 1,
    deselectable: false,
    disabled: false,
    readOnly: false,
    label: "",
    name: "",
    loop: false,
    directionForKey: readDirectionForKey,
  },
  options: {
    value: "number",
    defaultValue: "number",
    max: "number",
    step: "number",
    deselectable: "boolean",
    disabled: "boolean",
    readOnly: "boolean",
    label: "string",
    name: "string",
    loop: "boolean",
    getValueLabel: "value",
    directionForKey: "callback",
    onChange: "callback",
  },
  controlled: ["value"],
  state: (options) => ({
    value: options.value ?? options.defaultValue ?? null,
    focus: undefined,
    focusRequest: 0,
    highlighted: null,
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
  }),
  // `value` is controlled-folded by the kernel; sync only carries the flags.
  sync: (options) => ({
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
  }),
  api: ({ get, set, options, emit }) => {
    const scores = (): number[] => ratingScores(options().max, options().step);
    const interactive = (): boolean =>
      options().disabled !== true && options().readOnly !== true;

    const focus = (score: number | undefined, request = false): void => {
      const current = get();
      if (current.focus !== score || request) {
        set({
          focus: score,
          ...(request ? { focusRequest: current.focusRequest + 1 } : {}),
        });
      }
    };

    const change = (
      next: number | null,
      reason: RatingRadiosChangeReason,
      event?: unknown,
    ): boolean => {
      if (!interactive()) {
        return false;
      }
      if (get().value === next) {
        return true;
      }
      const details = createDetails<RatingRadiosChangeReason>({
        reason,
        ...(event === undefined ? {} : { event }),
      });
      emit("onChange", next, details);
      if (details.canceled) {
        return false;
      }
      // A controlled rating is written by the host's prop; the report above is
      // the whole of what the primitive can do about it.
      set({ value: next });
      return true;
    };

    const api: PrimitiveRatingRadiosApi = {
      value() {
        return get().value;
      },
      focused() {
        return resolveRoving(scores(), get().focus, get().value);
      },
      highlighted() {
        return get().highlighted;
      },
      check(score, event) {
        if (!interactive()) {
          return;
        }
        const clears = score === get().value && options().deselectable === true;
        change(clears ? null : score, "item-press", event);
        focus(score, true);
      },
      setValue(score, event, reason = "imperative") {
        if (score === null) {
          return change(null, reason, event);
        }
        const parts = partsPerStar(options().step);
        const snapped = settle(Math.round(score * parts) / parts);
        // A score no radio has, like 4.5 with whole stars, checks nothing: the
        // scores are the component's vocabulary, and this is not one of them.
        if (!scores().includes(snapped) || Math.abs(snapped - score) >= 1e-4) {
          return false;
        }
        const taken = change(snapped, reason, event);
        if (taken) {
          focus(snapped, true);
        }
        return taken;
      },
      step(direction, event) {
        if (!interactive()) {
          return;
        }
        const list = scores();
        if (list.length === 0) {
          return;
        }
        const from = list.indexOf(api.focused() ?? Number.NaN);
        let next = from === -1 ? (direction === 1 ? 0 : list.length - 1) : from + direction;
        if (next < 0) {
          next = options().loop === true ? list.length - 1 : 0;
        } else if (next >= list.length) {
          next = options().loop === true ? 0 : list.length - 1;
        }
        const target = list[next];
        if (target === undefined) {
          return;
        }
        change(target, "list-navigation", event);
        focus(target, true);
      },
      jump(to) {
        if (!interactive()) {
          return;
        }
        const list = scores();
        const target = to === "first" ? list[0] : list[list.length - 1];
        if (target !== undefined) {
          focus(target, true);
        }
      },
      highlight(score) {
        if (get().highlighted !== score) {
          set({ highlighted: score });
        }
      },
      reset() {
        change(options().defaultValue ?? null, "reset");
      },
    };
    return api;
  },
  slots: (_state, options) => {
    const max = Math.max(0, Math.floor(options.max ?? DEFAULT_MAX));
    const step = options.step;
    const parts = partsPerStar(step);
    const scores = ratingScores(max, step);
    const readOnly = options.readOnly === true;
    const label = (score: number): string =>
      (options.getValueLabel ?? defaultValueLabel)(score, max);

    /** The score the stars draw: the previewed one while a pointer is over them. */
    const shown = (current: PrimitiveRatingRadiosState): number | null =>
      current.highlighted ?? current.value;

    const fillOf = (current: PrimitiveRatingRadiosState, index: number): number =>
      ratingStarFill(shown(current), index);

    const checkedStar = (current: PrimitiveRatingRadiosState, index: number): boolean =>
      current.value !== null && Math.ceil(current.value) === index + 1;

    const highlightedStar = (
      current: PrimitiveRatingRadiosState,
      index: number,
    ): boolean =>
      current.highlighted !== null && index + 1 <= Math.ceil(current.highlighted);

    const scoreAt = (index: number | undefined): number | undefined =>
      index === undefined ? undefined : scores[index];

    return {
      root: {
        tag: "div",
        role: readOnly ? "img" : "radiogroup",
        selects: (current) => [
          current.value,
          current.highlighted,
          current.focus,
          current.focusRequest,
          current.disabled,
          current.readOnly,
        ],
        state: (current) => ({
          value: current.value,
          highlighted: current.highlighted,
          max,
          disabled: current.disabled,
          readOnly: current.readOnly,
        }),
        attrs: (current): Record<string, AttrValue> => ({
          // A read-only rating is a picture of a score, which names itself; the
          // interactive one is a radio group whose radios carry the scores.
          role: readOnly ? "img" : "radiogroup",
          "data-part": "rating",
          "data-slot": "rating",
          "aria-label": readOnly
            ? label(current.value ?? 0)
            : options.label === undefined || options.label === ""
              ? undefined
              : options.label,
          "aria-disabled": current.disabled ? "true" : undefined,
          "data-value": current.value === null ? undefined : current.value,
          "data-max": max,
          "data-disabled": current.disabled ? "" : undefined,
          "data-readonly": current.readOnly ? "" : undefined,
        }),
        bind: (el, ctx) => {
          const offControl = registerControl(ctx.api, el);
          const offRoving = bindRovingGroup(el, ctx, {
            role: "radio",
            targetValue: (_current, api) => {
              const score = api.focused();
              return score === undefined ? undefined : String(score);
            },
            focusRequest: (current) => current.focusRequest,
          });
          return () => {
            offControl();
            offRoving();
          };
        },
        on: (_current, _options, ctx) => ({
          keydown: (event: unknown) => {
            const input = event as RatingKeyInput;
            const key = input.key;
            if (typeof key !== "string") {
              return;
            }
            const rtl = (options.directionForKey?.(event) ?? "ltr") === "rtl";
            let handled = true;
            // Both arrow pairs move in either direction, as native radios do.
            switch (key) {
              case "ArrowRight":
                ctx.api.step(rtl ? -1 : 1, event);
                break;
              case "ArrowLeft":
                ctx.api.step(rtl ? 1 : -1, event);
                break;
              case "ArrowDown":
                ctx.api.step(1, event);
                break;
              case "ArrowUp":
                ctx.api.step(-1, event);
                break;
              case "Home":
                ctx.api.jump("first");
                break;
              case "End":
                ctx.api.jump("last");
                break;
              case " ":
              case "Spacebar": {
                const score = ctx.api.focused();
                if (score !== undefined) {
                  ctx.api.check(score, event);
                }
                break;
              }
              case "Enter": {
                // Enter submits the form, as on a native radio, and never checks.
                const target = (event as { target?: unknown }).target;
                if (target instanceof Element && (event as { repeat?: boolean }).repeat !== true) {
                  submitImplicitly(formOf(target));
                }
                break;
              }
              default:
                handled = false;
            }
            if (handled) {
              // The radios are buttons: Space and Enter would activate them a
              // second time, and the arrows would scroll the page.
              input.preventDefault();
            }
          },
          // A pointer over the stars previews the score it would set. The score
          // comes off the radio under the pointer, the one DOM fact a listener
          // here can read, because the radios cover the stars.
          pointermove: (event: unknown) => {
            if ((event as { pointerType?: unknown }).pointerType === "touch") {
              return;
            }
            if (options.disabled === true || readOnly) {
              return;
            }
            const score = scoreOfTarget(event);
            if (score !== undefined) {
              ctx.api.highlight(score);
            }
          },
          pointerleave: () => ctx.api.highlight(null),
        }),
      },
      // One star: the picture, with the radios that pick its score over it.
      item: {
        tag: "span",
        when: (_current, _options, at) => at.index !== undefined && at.index < max,
        selects: (current, _opts, at) => {
          const index = at.index ?? 0;
          return [
            fillOf(current, index),
            checkedStar(current, index),
            highlightedStar(current, index),
            current.disabled,
            current.readOnly,
          ];
        },
        state: (current, _opts, at) => {
          const index = at.index ?? 0;
          const fill = fillOf(current, index);
          return {
            index,
            fill,
            filled: fill === 1,
            partial: fill > 0 && fill < 1,
            checked: checkedStar(current, index),
            highlighted: highlightedStar(current, index),
            disabled: current.disabled,
            readOnly: current.readOnly,
            value: current.value,
            max,
          };
        },
        attrs: (current, _opts, at): Record<string, AttrValue> => {
          const index = at.index ?? 0;
          const fill = fillOf(current, index);
          return {
            "data-part": "item",
            "data-slot": "rating-item",
            "data-index": index,
            "data-checked": checkedStar(current, index) ? "" : undefined,
            "data-filled": fill === 1 ? "" : undefined,
            "data-partial": fill > 0 && fill < 1 ? "" : undefined,
            "data-highlighted": highlightedStar(current, index) ? "" : undefined,
            "data-disabled": current.disabled ? "" : undefined,
            "data-readonly": current.readOnly ? "" : undefined,
            // The radios are placed inside this box, and the fill is what a
            // stylesheet draws the star with.
            style: `position:relative;--rating-fill:${String(fill)}`,
          };
        },
      },
      // One score. A read-only rating renders none: an image holds nothing
      // focusable, and the hidden inputs submit the score without them.
      radio: {
        tag: "button",
        role: "radio",
        when: (_current, _options, at) =>
          !readOnly && scoreAt(at.index) !== undefined,
        selects: (current, _opts, at) => {
          const score = scoreAt(at.index);
          return [
            score,
            score === current.value,
            score === resolveRoving(scores, current.focus, current.value),
            current.disabled,
          ];
        },
        state: (current, _opts, at) => {
          const score = scoreAt(at.index) ?? 0;
          return {
            value: score,
            label: label(score),
            checked: score === current.value,
            disabled: current.disabled,
          };
        },
        attrs: (current, _opts, at): Record<string, AttrValue> => {
          const score = scoreAt(at.index);
          if (score === undefined) {
            return {};
          }
          const checked = score === current.value;
          const roving = resolveRoving(scores, current.focus, current.value);
          const part = Math.round((score - Math.ceil(score) + 1) * parts) - 1;
          return {
            type: "button",
            role: "radio",
            "aria-checked": checked ? "true" : "false",
            // The score is the radio's whole name: the star beside it is a
            // picture, and a picture has no words.
            "aria-label": label(score),
            "aria-disabled": current.disabled ? "true" : undefined,
            disabled: current.disabled ? true : undefined,
            tabindex: current.disabled ? undefined : score === roving ? 0 : -1,
            "data-value": score,
            "data-part": "radio",
            "data-slot": "rating-radio",
            "data-state": checked ? "checked" : "unchecked",
            "data-checked": checked ? "" : undefined,
            // Each radio covers its own part of the star it sits in, so a
            // press on the left half of a star is the half score.
            style:
              `position:absolute;inset-block:0;inset-inline-start:${String((part / parts) * 100)}%;` +
              `width:${String(100 / parts)}%;margin:0;padding:0;border:0;background:none`,
          };
        },
        on: (_current, _options, ctx, at) => {
          const score = scoreAt(at.index);
          if (score === undefined) {
            return {};
          }
          return { click: (event: unknown) => ctx.api.check(score, event) };
        },
      },
      // The form value carrier: one hidden radio per score, so the score
      // submits and resets the way native radios do.
      input: {
        tag: "input",
        when: (_current, _options, at) =>
          (options.name ?? "") !== "" && scoreAt(at.index) !== undefined,
        selects: (current, _opts, at) => {
          const score = scoreAt(at.index);
          return [score, score === current.value, current.disabled];
        },
        state: (current, _opts, at) => {
          const score = scoreAt(at.index);
          return {
            value: score === undefined ? "" : String(score),
            checked: score === current.value,
            disabled: current.disabled,
          };
        },
        attrs: (current, _opts, at): Record<string, AttrValue> => {
          const score = scoreAt(at.index);
          if (score === undefined) {
            return {};
          }
          const carrier = formValueCarrier({
            name: options.name ?? "",
            type: "radio",
            value: String(score),
            checked: score === current.value,
            disabled: current.disabled,
            slot: "rating-input",
          });
          return { ...carrier, "data-part": "input" };
        },
        bind: (el, ctx) => {
          const input = el as HTMLInputElement;
          // `checked` is a live property on an input: the attribute alone stops
          // counting once anything has written the property, and no one clicks
          // these inputs, so the binding writes it for every score change.
          const writeChecked = (): void => {
            const score = scoreAt(ctx.address().index);
            const checked = score !== undefined && score === ctx.get().value;
            if (input.checked !== checked) {
              input.checked = checked;
            }
          };
          writeChecked();
          const offState = ctx.subscribe(writeChecked);
          const offCarrier = bindFormCarrier(input, {
            focus: () => {
              const group = controlOf(ctx.api);
              const radio = group?.querySelector<HTMLElement>('[role="radio"]:not([disabled])');
              (radio ?? group)?.focus();
            },
            reset: () => ctx.api.reset(),
          });
          return () => {
            offState();
            offCarrier();
          };
        },
      },
    };
  },
  agent: {
    actions: {
      setValue: { args: { value: "number" } },
    },
    contract: ({ api }) => ({
      state: () => String(api.value() ?? ""),
      restore: (value) => {
        if (value === "") {
          return api.setValue(null);
        }
        const next = Number(value);
        if (!Number.isFinite(next)) {
          return false;
        }
        return api.setValue(next);
      },
    }),
  },
});
