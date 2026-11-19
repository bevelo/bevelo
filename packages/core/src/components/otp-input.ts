// A one-time-code input: N single-character fields that behave as one control.
//
// The interesting part is not the boxes, it is the focus contract. Typing has to
// advance, Backspace has to walk back through empty cells, a pasted code has to
// distribute across the boxes, and exactly one box is in the tab order at a
// time. The cells are therefore one signal (the code) plus one signal (where the
// roving tab stop is), and the view derives every attribute from those two.
//
// engines/roving.ts is not used here on purpose: it writes tabindex directly to
// the DOM, while the tab stop of an OTP is a function of the value and has to
// follow re-renders. Rendering tabindex from state, as calendar.ts does, keeps
// the two from fighting.
//
// Ids: the cells are addressed by their position (data-index) and named by their
// aria-label, so the component needs no id to work — none is generated. A host
// that labels the group with `aria-labelledby` may pass `id` and get one stable
// per-cell id per box. A host whose server-rendered cells must hydrate against
// the same ids should pass `id` for a stable id in server-rendered output. Two
// instances rendering the same id is a host error — ids must be unique in a
// document.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import { formValueCarrier } from "../foundation/forms";
import type { Child, Description } from "../render";

export const OTP_TYPES = ["numeric", "alphanumeric"] as const;

export type OtpType = (typeof OTP_TYPES)[number];

/** The longest code this input will render; longer props are clamped. */
const MAX_LENGTH = 32;

const NUMERIC = /^[0-9]$/;
const ALPHANUMERIC = /^[0-9a-zA-Z]$/;

/** Turns a string or a list of characters into exactly length cells. */
export function toCells(value: string | readonly string[] | undefined, length: number): string[] {
  if (Array.isArray(value)) {
    // Positional, not joined: ["", "1"] and "1" are different codes.
    const list = value as readonly string[];
    return Array.from({ length }, (_, index) => list[index] ?? "");
  }
  const source = value ?? "";
  return Array.from({ length }, (_, index) => source[index] ?? "");
}

/** Keeps the characters this input accepts, in order. */
export function sanitizeOtp(text: string, type: OtpType): string {
  const pattern = type === "numeric" ? NUMERIC : ALPHANUMERIC;
  let out = "";
  for (const character of text) {
    if (pattern.test(character)) {
      out += character;
    }
  }
  return out;
}

/** The cell count a length prop asks for, kept finite and sane. */
function cellCount(value: number): number {
  if (!Number.isFinite(value)) {
    return 6;
  }
  return Math.max(0, Math.min(MAX_LENGTH, Math.trunc(value)));
}

export const otpInput = defineComponent({
  name: "otp-input",
  props: {
    /** Controlled code: a string or one character per cell. */
    value: prop.data<string | readonly string[]>(),
    length: prop.number(6),
    disabled: prop.boolean(false),
    readOnly: prop.boolean(false),
    /** Accessible name of the group. */
    label: prop.text("Verification code"),
    /** Form field name; when present a hidden input submits the code. */
    name: prop.text(""),
    type: prop.choice(OTP_TYPES, "numeric"),
    /** Called once each time the code becomes complete. */
    onComplete: prop.fn<(value: string) => void>(),
    onChange: prop.fn<(value: string) => void>().aliasedAs("onValueChange"),
    /** Id prefix for the cells (`${id}-cell-<index>`). Pass `id` for a stable id
     * in server-rendered output; no id is generated when it is absent. Rendering
     * two instances with the same id is a host error — ids must be unique in a
     * document. */
    id: prop.text(""),
    /**
     * Cells per visual group; 0 renders one unbroken row.
     *
     * A code written as 3 + 3 is read in two bursts, and the separator between
     * the groups is what makes the grouping visible. The separator is
     * decoration: the cells stay one control and one tab stop, and a screen
     * reader hears the digit labels, not a dash.
     */
    groupSize: prop.number(0),
  },
  setup({ props, scope, signal }) {
    const internal = signal<string[]>(toCells(undefined, cellCount(props.peek().length)));
    // Where the roving tab stop is. A focus event or a move writes it; a render
    // only reads it.
    const focusIndex = signal(0);
    // The last complete code reported, so a re-render or a repeated event does
    // not fire onComplete twice for the same code.
    const lastComplete = signal<string | undefined>(undefined);
    const cellElements: (HTMLInputElement | undefined)[] = [];

    const count = (): number => cellCount(props.peek().length);

    /** The code in effect: the host's when controlled, ours otherwise. */
    const readCells = (): string[] => {
      const p = props();
      return toCells(p.value === undefined ? internal() : p.value, cellCount(p.length));
    };

    const cellAt = (index: number): HTMLInputElement | undefined => cellElements[index];

    const focusCell = (index: number): void => {
      const clamped = Math.max(0, Math.min(count() - 1, index));
      focusIndex.set(clamped);
      cellAt(clamped)?.focus();
    };

    /** Writes the code into the cell elements without waiting for a render. */
    const syncDom = (): void => {
      const values = readCells();
      for (let index = 0; index < values.length; index += 1) {
        const element = cellAt(index);
        const next = values[index] ?? "";
        if (element && element.value !== next) {
          element.value = next;
        }
      }
    };

    const report = (next: string[]): void => {
      const p = props.peek();
      const joined = next.join("");
      if (p.value === undefined) {
        internal.set([...next]);
      }
      p.onChange?.(joined);
      const complete = next.length > 0 && next.every((cell) => cell !== "");
      if (complete) {
        if (lastComplete.peek() !== joined) {
          lastComplete.set(joined);
          p.onComplete?.(joined);
        }
      } else if (lastComplete.peek() !== undefined) {
        lastComplete.set(undefined);
      }
      syncDom();
    };

    // State -> DOM. The input event leaves the cells holding what was typed, so
    // this normally writes nothing; it exists so a controlled update or an api
    // call reaches cells whose DOM values are already dirty from typing.
    scope.effect(() => {
      const values = readCells();
      for (let index = 0; index < values.length; index += 1) {
        const element = cellElements[index];
        const next = values[index] ?? "";
        if (element && element.value !== next) {
          element.value = next;
        }
      }
    });

    /** Applies sanitized characters starting at a cell index. */
    const applyAt = (index: number, text: string): void => {
      const p = props.peek();
      if (p.disabled || p.readOnly) {
        syncDom();
        return;
      }
      const chars = sanitizeOtp(text, p.type);
      if (chars === "") {
        // Everything typed was refused (a letter in a numeric code): put the
        // cell back to what the state says instead of leaving it dirty.
        syncDom();
        return;
      }
      const next = readCells();
      let cursor = index;
      for (const character of chars) {
        if (cursor >= next.length) {
          break;
        }
        next[cursor] = character;
        cursor += 1;
      }
      report(next);
      // Advance to the next box, or stay on the last one.
      focusCell(Math.min(cursor, Math.max(0, next.length - 1)));
    };

    /** Movement shared by arrows and Home/End; returns whether it moved. */
    const move = (index: number, key: string): boolean => {
      const length = count();
      if (length === 0) {
        return false;
      }
      let target: number | undefined;
      if (key === "ArrowLeft") {
        target = Math.max(0, index - 1);
      } else if (key === "ArrowRight") {
        target = Math.min(length - 1, index + 1);
      } else if (key === "Home") {
        target = 0;
      } else if (key === "End") {
        target = length - 1;
      }
      if (target === undefined) {
        return false;
      }
      focusCell(target);
      return true;
    };

    return {
      api: {
        /** The code currently shown, including its empty cells. */
        value(): string {
          return readCells().join("");
        },
        setValue(value: string | readonly string[]) {
          if (props.peek().disabled || props.peek().readOnly) {
            return;
          }
          report(toCells(value, count()));
        },
        clear() {
          if (props.peek().disabled || props.peek().readOnly) {
            return;
          }
          report(toCells(undefined, count()));
          focusCell(0);
        },
        focus(index = 0) {
          focusCell(index);
        },
      },
      mount() {
        return () => {
          cellElements.length = 0;
        };
      },
      view() {
        const p = props();
        const length = cellCount(p.length);
        const cells = readCells();
        const editable = !p.disabled && !p.readOnly;
        const complete = length > 0 && cells.every((cell) => cell !== "");
        const carrier = formValueCarrier({
          name: p.name,
          type: "hidden",
          value: cells.join(""),
          disabled: p.disabled,
          slot: "otp-input-input",
        });
        const stop = Math.min(focusIndex(), Math.max(0, length - 1));
        const tabIndex = (index: number): number => (p.disabled || index !== stop ? -1 : 0);

        // Grouping is a presentation choice over the same cells: each run is
        // wrapped so the reference's group frame and separator can be styled,
        // and the separator between runs is hidden from assistive technology.
        const groupedCells = (cells: readonly Description[]): Child[] => {
          const groupSize = Math.max(0, Math.trunc(p.groupSize));
          if (groupSize === 0 || cells.length <= groupSize) {
            return [...cells];
          }
          const out: Child[] = [];
          for (let start = 0; start < cells.length; start += groupSize) {
            if (start > 0) {
              out.push({
                tag: "span",
                key: "separator:" + start,
                attrs: {
                  "data-part": "separator",
                  "data-slot": "otp-input-separator",
                  "aria-hidden": "true",
                },
                children: ["\u2013"],
              });
            }
            out.push({
              tag: "div",
              key: "group:" + start,
              attrs: { "data-part": "group", "data-slot": "otp-input-group" },
              children: cells.slice(start, start + groupSize),
            });
          }
          return out;
        };

        const cell = (index: number): Description => ({
          tag: "input",
          key: "cell:" + index,
          attrs: {
            type: "text",
            id: p.id === "" ? undefined : p.id + "-cell-" + index,
            inputmode: p.type === "numeric" ? "numeric" : "text",
            autocomplete: index === 0 ? "one-time-code" : "off",
            maxlength: 1,
            value: cells[index] ?? "",
            "aria-label": "Digit " + (index + 1) + " of " + length,
            "aria-disabled": p.disabled ? "true" : undefined,
            "aria-readonly": p.readOnly ? "true" : undefined,
            disabled: p.disabled ? true : undefined,
            readonly: p.readOnly ? true : undefined,
            tabindex: tabIndex(index),
            "data-index": index,
            "data-slot": "otp-input-slot",
            "data-filled": cells[index] === "" ? undefined : "",
          },
          ref: (element) => {
            if (element instanceof HTMLInputElement) {
              cellElements[index] = element;
            } else {
              cellElements[index] = undefined;
            }
          },
          on: {
            focus: () => {
              focusIndex.set(index);
            },
            input: (event) => {
              if (!(event.target instanceof HTMLInputElement)) {
                return;
              }
              applyAt(index, event.target.value);
            },
            keydown: (event) => {
              if (!(event instanceof KeyboardEvent) || p.disabled) {
                return;
              }
              if (move(index, event.key)) {
                event.preventDefault();
                return;
              }
              if (event.key === "Backspace" || event.key === "Delete") {
                if (!editable) {
                  return;
                }
                event.preventDefault();
                const current = readCells();
                const next = [...current];
                if (event.key === "Delete" || next[index] !== "") {
                  next[index] = "";
                } else if (index > 0) {
                  next[index - 1] = "";
                }
                report(next);
                if (event.key === "Backspace" && current[index] === "" && index > 0) {
                  focusCell(index - 1);
                }
                return;
              }
              if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
                // Typing reaches the cell through the input event; this handler
                // only refuses characters the code does not accept before the
                // browser paints them.
                if (p.type === "numeric" && !NUMERIC.test(event.key)) {
                  event.preventDefault();
                }
              }
            },
            paste: (event) => {
              event.preventDefault();
              const clipboard = (event as ClipboardEvent).clipboardData;
              const text =
                clipboard && typeof clipboard.getData === "function"
                  ? clipboard.getData("text")
                  : "";
              applyAt(index, text);
            },
          },
        });

        return {
          tag: "div",
          attrs: {
            role: "group",
            "data-slot": "otp-input",
            "aria-label": p.label || undefined,
            "aria-disabled": p.disabled ? "true" : undefined,
            "data-state": complete ? "complete" : "incomplete",
            "data-disabled": p.disabled ? "" : undefined,
            "data-readonly": p.readOnly ? "" : undefined,
            "data-length": length,
            "data-filled-count": cells.filter((value) => value !== "").length,
          },
          children: [
            ...groupedCells(Array.from({ length }, (_, index) => cell(index))),
            ...(carrier === null
              ? []
              : [{ tag: "input", attrs: { ...carrier, "data-part": "input" } }]),
          ],
        };
      },
    };
  },
});