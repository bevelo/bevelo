// A one-time-code input primitive: N single-character cells that behave as one
// control. No DOM, no element array, no focus calls.
//
// The interesting part is not the boxes, it is the focus contract. Typing has to
// advance, Backspace has to walk back through empty cells, a pasted code has to
// distribute across the boxes, and exactly one box is in the tab order at a
// time. The cells are therefore one state field (the code) plus one (where the
// roving tab stop is), and every attribute is derived from those two.
//
// Focus itself is DOM work, so the primitive *asks* instead of doing: whenever a
// gesture should move the caret it bumps `state.focusRequest` beside the new
// `focusIndex`, and the adapter focuses the cell at that index when the counter
// changes. A `focus` event that merely reports where the user clicked writes
// `focusIndex` alone, so the two never fight. `focusRequest` is a plain number,
// which means it is also what a test reads to see that the primitive asked.
//
// Grouping is presentation over the same cells: `state.groups` says how many runs
// `groupSize` makes, and the `group`/`separator` parts are addressed by run. The
// adapter decides the nesting, because a slot cannot contain another slot.
//
// The code is controlled or the instance's own. `toCells` and `sanitizeOtp` come
// from ./otp-input-logic, the one definition of what a cell is and which
// characters a numeric code accepts.
//
// @stable

import { formValueCarrier } from "../foundation/forms";
import {
  sanitizeOtp,
  toCells,
  type OtpType,
} from "./otp-input-logic";
import { readDirectionForKey } from "../bindings/roving-dom";
import { bindOtpRoot } from "../bindings/text-field-behavior";
import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import { inputClipboardText, inputKeyStroke, preventInputDefault } from "../kernel/input";
import type { AttrValue } from "../description";

/** The longest code this input will render; longer props are clamped. */
const MAX_LENGTH = 32;

export type PrimitiveOtpInputOptions = {
  /** Controlled code: a string or one character per cell. */
  value?: string | readonly string[];
  length?: number;
  disabled?: boolean;
  readOnly?: boolean;
  /** Accessible name of the group. */
  label?: string;
  /** Form field name; when present a hidden input submits the code. */
  name?: string;
  type?: OtpType;
  /** Called once each time the code becomes complete. */
  onComplete?: (value: string) => void;
  onChange?: (value: string) => void;
  /** Id prefix for the cells (`${id}-cell-<index>`); none is generated. */
  id?: string;
  /** Cells per visual group; 0 renders one unbroken row. */
  groupSize?: number;
};

export type PrimitiveOtpInputState = {
  /** The code in effect, one entry per cell. */
  cells: string[];
  /** The cell count the instance renders. */
  length: number;
  /** Where the roving tab stop is. */
  focusIndex: number;
  /** Whether a cell has focus, so the cell typing goes to is active. */
  focused: boolean;
  /**
   * Bumps exactly when the primitive asks the adapter to move focus. The
   * adapter focuses `focusIndex` when it changes; a `focus` event driven by the
   * user leaves it alone.
   */
  focusRequest: number;
  /** The last complete code reported, so `onComplete` fires once per code. */
  lastComplete: string | undefined;
  disabled: boolean;
  readOnly: boolean;
  type: OtpType;
  /** The sanitised cells-per-group value. */
  groupSize: number;
  /** How many visual runs `groupSize` makes; 1 when ungrouped. */
  groups: number;
};

export type PrimitiveOtpInputApi = {
  /** The code currently shown, including its empty cells. */
  value(): string;
  /** Writes a code through the component's own path (reported, not focused). */
  setValue(value: string | readonly string[]): void;
  /** Clears every cell and asks for focus on the first one. */
  clear(): void;
  /** Asks the adapter to focus a cell (and moves the roving tab stop). */
  focus(index?: number): void;
  /** Applies sanitised characters starting at a cell (input and paste). */
  apply(index: number, text: string): void;
  /** The digit one cell currently holds, read live ("" when empty). */
  cellAt(index: number): string;
  /** Clears one cell; `forward` is Delete, `back` is Backspace. */
  erase(index: number, direction: "back" | "forward"): void;
  /** Moves the roving tab stop for an arrow/Home/End key; returns whether it did. */
  move(index: number, key: string): boolean;
  /** Records the cell the user focused (the focus listener). */
  setFocusIndex(index: number): void;
  /** Records that focus left the cells. */
  blur(): void;
  /** Whether this code's alphabet accepts a typed character. */
  accepts(key: string): boolean;
};

/** The cell count a length prop asks for, kept finite and sane. */
function cellCount(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) {
    return 6;
  }
  return Math.max(0, Math.min(MAX_LENGTH, Math.trunc(value)));
}

/** The groups a cell count makes at a given group size: 1 when ungrouped. */
function groupCountOf(length: number, groupSize: number): number {
  if (groupSize === 0 || length <= groupSize) {
    return 1;
  }
  return Math.ceil(length / groupSize);
}

function groupSizeOf(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.trunc(value));
}

function typeOf(value: OtpType | undefined): OtpType {
  return value === "alphanumeric" ? "alphanumeric" : "numeric";
}

function sameCells(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((cell, index) => cell === b[index]);
}

export const otpInputPrimitive = definePrimitive<
  PrimitiveOtpInputOptions,
  PrimitiveOtpInputState,
  PrimitiveOtpInputApi
>({
  name: "otp-input",
  defaults: {
    length: 6,
    disabled: false,
    readOnly: false,
    label: "Verification code",
    name: "",
    type: "numeric",
    id: "",
    groupSize: 0,
  },
  options: {
    value: "value",
    length: "number",
    disabled: "boolean",
    readOnly: "boolean",
    label: "string",
    name: "string",
    type: "string",
    onComplete: "callback",
    onChange: "callback",
    id: "id",
    groupSize: "number",
  },
  state: (options) => {
    const length = cellCount(options.length);
    const groupSize = groupSizeOf(options.groupSize);
    return {
      cells: toCells(options.value, length),
      length,
      focusIndex: 0,
      focused: false,
      focusRequest: 0,
      lastComplete: undefined,
      disabled: options.disabled === true,
      readOnly: options.readOnly === true,
      type: typeOf(options.type),
      groupSize,
      groups: groupCountOf(length, groupSize),
    };
  },
  sync: (options, state) => {
    const length = cellCount(options.length);
    const groupSize = groupSizeOf(options.groupSize);
    const next: Partial<PrimitiveOtpInputState> = {
      length,
      disabled: options.disabled === true,
      readOnly: options.readOnly === true,
      type: typeOf(options.type),
      groupSize,
      groups: groupCountOf(length, groupSize),
      // The tab stop cannot sit past the last cell after a shrink.
      focusIndex: Math.max(0, Math.min(length - 1, state.focusIndex)),
    };
    // A controlled code wins; an uncontrolled one keeps what it has, re-cut to
    // the new length (positional, so ["", "1"] and "1" stay different codes).
    const source = options.value ?? (length === state.length ? undefined : state.cells);
    if (source !== undefined) {
      const cells = toCells(source, length);
      if (!sameCells(cells, state.cells)) {
        next.cells = cells;
      }
    }
    return next;
  },
  api: ({ get, set, options, emit }) => {
    const editable = (): boolean => !get().disabled && !get().readOnly;

    const focusCell = (index: number): void => {
      const current = get();
      const clamped = Math.max(0, Math.min(current.length - 1, index));
      set({ focusIndex: clamped, focusRequest: current.focusRequest + 1 });
    };

    const report = (next: string[]): void => {
      const current = get();
      const joined = next.join("");
      // A controlled code is written by the host's prop, not by the gesture. The
      // adapter restores the cells from state, so a host that ignores onChange
      // sees the code snap back.
      if (options().value === undefined) {
        set({ cells: [...next] });
      }
      emit("onChange", joined);
      const complete = next.length > 0 && next.every((cell) => cell !== "");
      if (complete) {
        if (current.lastComplete !== joined) {
          set({ lastComplete: joined });
          emit("onComplete", joined);
        }
      } else if (current.lastComplete !== undefined) {
        set({ lastComplete: undefined });
      }
    };

    return {
      value() {
        return get().cells.join("");
      },
      setValue(value) {
        if (!editable()) {
          return;
        }
        report(toCells(value, get().length));
      },
      clear() {
        if (!editable()) {
          return;
        }
        report(toCells(undefined, get().length));
        focusCell(0);
      },
      focus(index = 0) {
        focusCell(index);
      },
      cellAt(index) {
        return get().cells[index] ?? "";
      },
      apply(index, text) {
        const current = get();
        if (current.disabled || current.readOnly) {
          return;
        }
        const chars = sanitizeOtp(text, current.type);
        if (chars === "") {
          // Everything typed was refused (a letter in a numeric code). The state
          // does not change, so there is nothing to re-render; an adapter that
          // owns the cell re-asserts its `value` after this listener (React's and
          // Solid's wrappers do).
          return;
        }
        const next = [...current.cells];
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
      },
      erase(index, direction) {
        const current = get();
        if (current.disabled || current.readOnly) {
          return;
        }
        const next = [...current.cells];
        if (direction === "forward" || next[index] !== "") {
          next[index] = "";
        } else if (index > 0) {
          next[index - 1] = "";
        }
        report(next);
        if (direction === "back" && current.cells[index] === "" && index > 0) {
          focusCell(index - 1);
        }
      },
      move(index, key) {
        const length = get().length;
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
      },
      setFocusIndex(index) {
        set({ focusIndex: Math.max(0, Math.min(get().length - 1, index)), focused: true });
      },
      blur() {
        if (get().focused) {
          set({ focused: false });
        }
      },
      accepts(key) {
        return key !== "" && sanitizeOtp(key, get().type) === key;
      },
    };
  },
  slots: (_state, options): Record<string, SlotDefinition<
    PrimitiveOtpInputOptions,
    PrimitiveOtpInputState,
    PrimitiveOtpInputApi
  >> => {
    return {
      root: {
        tag: "div",
        role: "group",
        selects: (current, opts) => [
          current.cells.join(""),
          current.length,
          current.disabled,
          current.readOnly,
          opts.label,
          current.groupSize,
          // No root attr reads these, but the root's own bind hook commits the
          // focus they request: a part's commit listeners only run when its
          // selects move, so the keys the hook reads must be in here.
          current.focusIndex,
          current.focusRequest,
        ],
        state: (current) => ({
          value: current.cells.join(""),
          length: current.length,
          complete: current.length > 0 && current.cells.every((cell) => cell !== ""),
          filled: current.cells.filter((cell) => cell !== "").length,
          focusIndex: current.focusIndex,
          focusRequest: current.focusRequest,
          disabled: current.disabled,
          readOnly: current.readOnly,
          groups: current.groups,
          groupSize: current.groupSize,
        }),
        attrs: (current): Record<string, AttrValue> => ({
          role: "group",
          "data-slot": "otp-input",
          "aria-label": (options.label ?? "") || undefined,
          "aria-disabled": current.disabled ? "true" : undefined,
          "data-state":
            current.length > 0 && current.cells.every((cell) => cell !== "")
              ? "complete"
              : "incomplete",
          "data-disabled": current.disabled ? "" : undefined,
          "data-readonly": current.readOnly ? "" : undefined,
          "data-length": current.length,
          "data-filled-count": current.cells.filter((cell) => cell !== "").length,
        }),
        bind: bindOtpRoot,
      },
      // One cell. Addressed by position; the adapter maps over `length` cells.
      cell: {
        tag: "input",
        when: (current, _options, address) => (address.index ?? 0) < current.length,
        selects: (current, opts, address) => {
          const index = address.index ?? 0;
          return [
            index < current.length,
            current.cells[index] ?? "",
            current.focusIndex === index,
            current.focused,
            current.disabled,
            current.readOnly,
            current.type,
            opts.id,
          ];
        },
        state: (current, _options, address) => {
          const index = address.index ?? 0;
          return {
            index,
            value: current.cells[index] ?? "",
            filled: (current.cells[index] ?? "") !== "",
            tabStop: !current.disabled && index === Math.min(current.focusIndex, Math.max(0, current.length - 1)),
          };
        },
        attrs: (current, _options, address): Record<string, AttrValue> => {
          const index = address.index ?? 0;
          const cell = current.cells[index] ?? "";
          const stop = Math.min(current.focusIndex, Math.max(0, current.length - 1));
          return {
            type: "text",
            id: (options.id ?? "") === "" ? undefined : `${options.id}-cell-${index}`,
            inputmode: current.type === "numeric" ? "numeric" : "text",
            autocomplete: index === 0 ? "one-time-code" : "off",
            maxlength: 1,
            value: cell,
            "aria-label": "Digit " + (index + 1) + " of " + current.length,
            "aria-disabled": current.disabled ? "true" : undefined,
            "aria-readonly": current.readOnly ? "true" : undefined,
            disabled: current.disabled ? true : undefined,
            readonly: current.readOnly ? true : undefined,
            tabindex: current.disabled || index !== stop ? -1 : 0,
            "data-index": index,
            "data-slot": "otp-input-slot",
            "data-filled": cell === "" ? undefined : "",
            "data-active": current.focused && index === stop ? "" : undefined,
          };
        },
        on: (_current, _options, ctx, address) => {
          const index = address.index ?? 0;
          return {
            focus: () => {
              ctx.api.setFocusIndex(index);
            },
            blur: () => {
              ctx.api.blur();
            },
            input: (event) => {
              const target = event.target as { value?: unknown } | null;
              if (target === null || typeof target.value !== "string") {
                return;
              }
              ctx.api.apply(index, target.value);
              const accepted = ctx.api.cellAt(index);
              if (target.value !== accepted) {
                target.value = accepted;
              }
            },
            keydown: (event) => {
              const stroke = inputKeyStroke(event);
              if (stroke === undefined || ctx.state.disabled) {
                return;
              }
              // The arrows follow the layout, so right to left they swap.
              const rtl = readDirectionForKey(event) === "rtl";
              const key =
                rtl && stroke.key === "ArrowLeft"
                  ? "ArrowRight"
                  : rtl && stroke.key === "ArrowRight"
                    ? "ArrowLeft"
                    : stroke.key;
              if (ctx.api.move(index, key)) {
                preventInputDefault(event);
                return;
              }
              if (key === "Backspace" || key === "Delete") {
                if (ctx.state.readOnly) {
                  return;
                }
                preventInputDefault(event);
                ctx.api.erase(index, key === "Delete" ? "forward" : "back");
                return;
              }
              if (key.length === 1 && !stroke.metaKey && !stroke.ctrlKey && !stroke.altKey) {
                // A filled cell takes no more text under maxlength=1, so the
                // key is applied here and replaces it. Input that arrives
                // without a key, from an input method or autofill, reaches the
                // cell through the input event.
                preventInputDefault(event);
                if (ctx.api.accepts(key) && !ctx.state.readOnly) {
                  ctx.api.apply(index, key);
                }
              }
            },
            paste: (event) => {
              preventInputDefault(event);
              const text = inputClipboardText(event) ?? "";
              ctx.api.apply(index, text);
            },
          };
        },
      },
      // One visual run of cells. The adapter nests `groupSize` cells inside each.
      group: {
        tag: "div",
        when: (current, _options, address) => {
          const index = address.index ?? 0;
          return current.groupSize > 0 && current.length > current.groupSize && index < current.groups;
        },
        selects: (current, _opts, address) => {
          const index = address.index ?? 0;
          return [
            current.groupSize > 0 && current.length > current.groupSize && index < current.groups,
          ];
        },
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "group",
          "data-slot": "otp-input-group",
        }),
      },
      // The dash between runs: decoration, hidden from the tree. Addressed by
      // the run it precedes, so a two-run code has exactly one separator.
      separator: {
        tag: "span",
        when: (current, _options, address) => {
          const index = address.index ?? 0;
          return (
            current.groupSize > 0 &&
            current.length > current.groupSize &&
            index > 0 &&
            index < current.groups
          );
        },
        selects: (current, _opts, address) => {
          const index = address.index ?? 0;
          return [
            current.groupSize > 0 &&
              current.length > current.groupSize &&
              index > 0 &&
              index < current.groups,
          ];
        },
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "separator",
          "data-slot": "otp-input-separator",
          "aria-hidden": "true",
        }),
      },
      // The form value carrier, whenever the host names the field.
      input: {
        tag: "input",
        when: () => (options.name ?? "") !== "",
        selects: (current, opts) => [
          (opts.name ?? "") !== "",
          opts.name,
          current.cells.join(""),
          current.disabled,
        ],
        attrs: (current): Record<string, AttrValue> => {
          const carrier = formValueCarrier({
            name: options.name ?? "",
            type: "hidden",
            value: current.cells.join(""),
            disabled: current.disabled,
            slot: "otp-input-input",
          });
          return { ...(carrier ?? {}), "data-part": "input" } as Record<string, AttrValue>;
        },
      },
    };
  },
  agent: {
    actions: {
      setValue: { args: { value: "string" } },
      clear: {},
    },
    contract: ({ api }) => ({
      state: () => api.value(),
      restore: (value) => {
        api.setValue(value);
        return true;
      },
    }),
  },
});
