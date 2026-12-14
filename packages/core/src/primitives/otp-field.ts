// A one-time code held in one real text field. The field sits invisible over
// the slots, so the browser's own typing, deleting, undo, paste, autofill,
// password managers and codes from a text message all work on it; the slots
// are drawn from the value and the field's selection.
//
// The primitive keeps the code, the selection the slots draw from, and the
// change and commit reports. The DOM work (writing the field, reading its
// selection, taking over a press so it lands on a slot) is in
// ../bindings/otp-field.
//
// @internal — the React OTP input's primitive; not a public subpath.

import { bindOtpFieldControl, focusOtpField } from "../bindings/otp-field";
import { createDetails, resolveSource } from "../kernel/details";
import type { ChangeDetails, ChangeSource } from "../kernel/details";
import type { AttrValue } from "../description";
import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import { OTP_BADGE_SPACE, cleanOtp, otpPattern, otpSlots } from "./otp-field-logic";
import type { OtpRange, OtpSlotData } from "./otp-field-logic";
import type { OtpType } from "./otp-input-logic";

export type { OtpRange, OtpSlotData } from "./otp-field-logic";

/** The longest code the field holds; a longer length is cut to it. */
const MAX_LENGTH = 32;

/** Why the code changed. */
export type OtpChangeReason = "input-change" | "paste" | "undo" | "redo" | "reset" | "restore" | "imperative";

/** What `onChange` receives after the code. `cancel()` keeps the code as it was. */
export type OtpChangeDetails = ChangeDetails<OtpChangeReason>;

/** What `onComplete` receives after the whole code. */
export type OtpCompleteDetails = {
  readonly reason: OtpChangeReason;
  readonly event?: unknown;
  readonly source: ChangeSource;
};

/** Options for a write from outside the field. */
export type OtpSetOptions = {
  readonly reason?: OtpChangeReason | undefined;
  readonly event?: unknown;
};

export type PrimitiveOtpFieldOptions = {
  /** The code, for a controlled field. */
  value?: string;
  /** The code an uncontrolled field starts with. A form reset returns to it. */
  defaultValue?: string;
  /** How many characters the code has, one slot each. */
  length?: number;
  /** Which characters it takes. Anything else typed, pasted or dropped is ignored. */
  type?: OtpType;
  /** The field's `autocomplete`. `one-time-code` lets phones offer a code from a message. */
  autoComplete?: string;
  disabled?: boolean;
  /** Focusable and submitted, but the code can't change. */
  readOnly?: boolean;
  /** Requires a code before the form submits. A partial code is too short either way. */
  required?: boolean;
  /** The name the field submits the code under. */
  name?: string;
  /** The id of a form elsewhere in the page that the field belongs to. */
  form?: string;
  /** The field's accessible name, when nothing else names it. */
  label?: string;
  /** The field's id. */
  id?: string;
  /** Every change: typing or deleting, a paste, undo and redo, a form reset, or a write from code. */
  onChange?: (value: string, details: OtpChangeDetails) => void;
  /** A change that fills every slot, with the whole code. */
  onComplete?: (value: string, details: OtpCompleteDetails) => void;
};

export type PrimitiveOtpFieldState = {
  value: string;
  /** What a form reset returns to. */
  initial: string;
  length: number;
  type: OtpType;
  disabled: boolean;
  readOnly: boolean;
  required: boolean;
  focused: boolean;
  /** The field's selection, which the slots draw from. */
  selection: OtpRange;
  /** Whether the browser reports the typed code too short, which changes the pattern. */
  tooShort: boolean;
  /** Whether a password manager's badge is on the page, so the field reaches past the slots. */
  pushBadge: boolean;
};

export type PrimitiveOtpFieldApi = {
  /** The code. */
  getValue(): string;
  /** Sets the code; characters the code doesn't take are dropped. False when canceled or unchanged. */
  setValue(value: string, options?: OtpSetOptions): boolean;
  /** Empties the code. False when canceled or already empty. */
  clear(options?: OtpSetOptions): boolean;
  /** Moves focus to the field. */
  focus(): void;
  /** Reports a code the field now holds. False when the host canceled it. */
  accept(value: string, reason: OtpChangeReason, event?: unknown): boolean;
  /** Puts the initial code back, as a form reset does. */
  reset(event?: unknown): boolean;
  /** Records the field's selection. */
  select(range: OtpRange): void;
  /** Records whether the field has focus. */
  setFocused(focused: boolean): void;
  /** Records whether the browser reports the code too short. */
  setTooShort(tooShort: boolean): void;
  /** Records whether a password manager's badge is on the page. */
  setPushBadge(push: boolean): void;
};

function lengthOf(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value < 1) {
    return 6;
  }
  return Math.min(MAX_LENGTH, Math.trunc(value));
}

function typeOf(value: OtpType | undefined): OtpType {
  return value === "alphanumeric" ? "alphanumeric" : "numeric";
}

const flag = (on: boolean): "" | undefined => (on ? "" : undefined);

// The slots change with every key and caret move; each state draws them once.
const drawn = /* @__PURE__ */ new WeakMap<PrimitiveOtpFieldState, OtpSlotData[]>();
function slotsOf(state: PrimitiveOtpFieldState): OtpSlotData[] {
  let slots = drawn.get(state);
  if (slots === undefined) {
    slots = otpSlots(state.value, state.length, state.focused ? state.selection : null);
    drawn.set(state, slots);
  }
  return slots;
}

/** What render functions and state-based class names receive. */
export type OtpFieldPartState = {
  readonly value: string;
  readonly slots: readonly OtpSlotData[];
  readonly focused: boolean;
  readonly complete: boolean;
  readonly disabled: boolean;
};

function partState(state: PrimitiveOtpFieldState): OtpFieldPartState {
  return {
    value: state.value,
    slots: slotsOf(state),
    focused: state.focused,
    complete: state.value.length === state.length,
    disabled: state.disabled,
  };
}

function stateFlags(state: PrimitiveOtpFieldState): Record<string, AttrValue> {
  return {
    "data-focused": flag(state.focused),
    "data-complete": flag(state.value.length === state.length),
    "data-filled": flag(state.value !== ""),
    "data-disabled": flag(state.disabled),
  };
}

// Invisible and over every slot, so a press anywhere lands in it, and as tall
// as the slots, so a phone puts its paste menu beside them. 16px text keeps
// iOS from zooming on focus, and squeezed letters keep the text from scrolling.
function controlStyle(state: PrimitiveOtpFieldState): string {
  const width = state.pushBadge ? `calc(100% + ${OTP_BADGE_SPACE}px)` : "100%";
  return [
    "position:absolute",
    "inset:0",
    `width:${width}`,
    "height:100%",
    state.pushBadge ? `clip-path:inset(0 ${OTP_BADGE_SPACE}px 0 0)` : "",
    "margin:0",
    "padding:0",
    "border:0",
    "outline:none",
    "box-shadow:none",
    "appearance:none",
    "background:transparent",
    "color:transparent",
    "-webkit-text-fill-color:transparent",
    "caret-color:transparent",
    "font-size:16px",
    "font-family:monospace",
    "letter-spacing:-0.5em",
  ]
    .filter((rule) => rule !== "")
    .join(";");
}

type Slots = Record<string, SlotDefinition<PrimitiveOtpFieldOptions, PrimitiveOtpFieldState, PrimitiveOtpFieldApi>>;

export const otpFieldPrimitive = /* @__PURE__ */ definePrimitive<PrimitiveOtpFieldOptions, PrimitiveOtpFieldState, PrimitiveOtpFieldApi>({
  name: "otp-input",
  defaults: {
    length: 6,
    type: "numeric",
    autoComplete: "one-time-code",
    disabled: false,
    readOnly: false,
    required: false,
    name: "",
    form: "",
    label: "",
    id: "",
  },
  options: {
    value: "string",
    defaultValue: "string",
    length: "number",
    type: "string",
    autoComplete: "string",
    disabled: "boolean",
    readOnly: "boolean",
    required: "boolean",
    name: "string",
    form: "string",
    label: "string",
    id: "string",
    onChange: "callback",
    onComplete: "callback",
  },
  controlled: ["value"],
  state: (options) => {
    const length = lengthOf(options.length);
    const type = typeOf(options.type);
    return {
      value: cleanOtp(options.value ?? options.defaultValue ?? "", type, length),
      initial: cleanOtp(options.defaultValue ?? "", type, length),
      length,
      type,
      disabled: options.disabled === true,
      readOnly: options.readOnly === true,
      required: options.required === true,
      focused: false,
      selection: { start: 0, end: 0 },
      tooShort: false,
      pushBadge: false,
    };
  },
  sync: (options, state) => {
    const length = lengthOf(options.length);
    const type = typeOf(options.type);
    const next: Partial<PrimitiveOtpFieldState> = {
      length,
      type,
      disabled: options.disabled === true,
      readOnly: options.readOnly === true,
      required: options.required === true,
    };
    if (options.defaultValue !== undefined) {
      next.initial = cleanOtp(options.defaultValue, type, length);
    }
    const value = cleanOtp(options.value ?? state.value, type, length);
    if (value !== state.value) {
      next.value = value;
    }
    return next;
  },
  api: ({ get, set, options, emit }) => {
    const complete = (value: string, reason: OtpChangeReason, event: unknown): void => {
      // A reset or a restored page puts a code back; nobody just entered it.
      if (value.length !== get().length || reason === "reset" || reason === "restore") {
        return;
      }
      emit("onComplete", value, {
        reason,
        ...(event === undefined ? {} : { event }),
        source: resolveSource(event),
      });
    };

    const accept = (value: string, reason: OtpChangeReason, event?: unknown): boolean => {
      const previous = get().value;
      if (value === previous) {
        return false;
      }
      const details = createDetails<OtpChangeReason>({ reason, ...(event === undefined ? {} : { event }) });
      emit("onChange", value, details);
      if (details.canceled) {
        return false;
      }
      // A controlled code changes when the host passes it back.
      if (options().value === undefined) {
        set({ value });
      }
      complete(value, reason, event);
      return true;
    };

    const write = (value: string, given: OtpSetOptions | undefined, fallback: OtpChangeReason): boolean => {
      const state = get();
      return accept(cleanOtp(value, state.type, state.length), given?.reason ?? fallback, given?.event);
    };

    const api: PrimitiveOtpFieldApi = {
      getValue: () => get().value,
      setValue: (value, given) => write(value, given, "imperative"),
      clear: (given) => write("", given, "imperative"),
      focus: () => focusOtpField(api),
      accept,
      reset: (event) => write(get().initial, { reason: "reset", event }, "reset"),
      select: (range) => {
        const current = get().selection;
        if (current.start !== range.start || current.end !== range.end) {
          set({ selection: { start: range.start, end: range.end } });
        }
      },
      setFocused: (focused) => {
        if (get().focused !== focused) {
          set({ focused });
        }
      },
      setTooShort: (tooShort) => {
        if (get().tooShort !== tooShort) {
          set({ tooShort });
        }
      },
      setPushBadge: (push) => {
        if (get().pushBadge !== push) {
          set({ pushBadge: push });
        }
      },
    };
    return api;
  },
  slots: (): Slots => ({
    // Holds the slots and the field over them.
    root: {
      tag: "div",
      state: partState,
      attrs: (state) => ({
        "data-slot": "otp-input",
        "data-state": state.value.length === state.length ? "complete" : "incomplete",
        ...stateFlags(state),
        "data-readonly": flag(state.readOnly),
        "data-length": state.length,
        style: "position:relative",
      }),
    },
    // The real field: it takes focus, holds the code and submits it.
    control: {
      tag: "input",
      state: partState,
      attrs: (state, options) => ({
        type: "text",
        id: options.id === "" ? undefined : options.id,
        maxlength: state.length,
        // A partial code is too short to submit.
        minlength: state.length,
        pattern: otpPattern(state.type, state.length, state.tooShort),
        inputmode: state.type === "numeric" ? "numeric" : "text",
        autocomplete: options.autoComplete === "" ? undefined : options.autoComplete,
        autocorrect: "off",
        autocapitalize: "off",
        spellcheck: "false",
        name: options.name === "" ? undefined : options.name,
        form: options.form === "" ? undefined : options.form,
        "aria-label": options.label === "" ? undefined : options.label,
        disabled: state.disabled ? true : undefined,
        readonly: state.readOnly ? true : undefined,
        required: state.required ? true : undefined,
        ...stateFlags(state),
        "data-part": "control",
        "data-slot": "otp-input-control",
        style: controlStyle(state),
      }),
      bind: (el, ctx) => bindOtpFieldControl(el as HTMLInputElement, ctx),
    },
    // A run of slots. Drawn only: the field is what's announced.
    group: {
      tag: "div",
      state: partState,
      attrs: (state) => ({
        "aria-hidden": "true",
        ...stateFlags(state),
        "data-part": "group",
        "data-slot": "otp-input-group",
      }),
    },
    // One character's box, addressed by its index.
    slot: {
      tag: "div",
      state: (state, _options, address) => {
        const index = address.index ?? 0;
        return {
          ...(slotsOf(state)[index] ?? { char: null, active: false, hasFakeCaret: false }),
          index,
          focused: state.focused,
          disabled: state.disabled,
        };
      },
      attrs: (state, _options, address) => {
        const index = address.index ?? 0;
        const slot = slotsOf(state)[index];
        return {
          "aria-hidden": "true",
          "data-index": index,
          "data-active": flag(slot?.active === true),
          "data-filled": flag(slot?.char !== null && slot?.char !== undefined),
          "data-fake-caret": flag(slot?.hasFakeCaret === true),
          "data-disabled": flag(state.disabled),
          "data-part": "slot",
          "data-slot": "otp-input-slot",
        };
      },
    },
    // Drawn between groups, like a dash.
    separator: {
      tag: "div",
      attrs: (state) => ({
        "aria-hidden": "true",
        "data-disabled": flag(state.disabled),
        "data-part": "separator",
        "data-slot": "otp-input-separator",
      }),
    },
  }),
  agent: {
    actions: {
      setValue: { args: { value: "string" } },
      clear: {},
    },
    contract: ({ api }) => ({
      state: () => api.getValue(),
      restore: (value) => {
        api.setValue(value);
        return true;
      },
    }),
  },
});
