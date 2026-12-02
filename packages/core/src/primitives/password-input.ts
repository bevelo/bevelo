// A password field with a reveal toggle, on the headless kernel.
//
// The control is a plain input like the kit's text input, with three facts of
// its own:
//
// - whether the characters are readable (`shown`). It changes the control's
//   `type`, the toggle's label and its `aria-pressed` together, so it lives in
//   state. It is a creation-time choice, like the switch's label shape: the
//   toggle belongs to the user once the component exists, so a host change to
//   `visible` after mount is ignored (the view-based component's rule).
// - whether Caps Lock is on. A keyboard fact, not a value: it arrives on a key
//   event, which is the only moment a browser can answer `getModifierState`.
// - how strong the text is, a score from 0 to 4 the primitive computes from the
//   value so a stylesheet can draw the meter.
//
// Toggling the `type` is the one DOM operation that can cost a user their place:
// assigning `input.type` can clear the selection and, in some browsers, drop
// focus. The kernel cannot do that restoration (plan W1-11 has no element
// binding); the adapter owns the element, so capturing and restoring the
// selection is wrapper work. This primitive publishes the `type` the control
// must carry and the `toggle` the user presses.
//
// Parts: root, control, toggle, hint (the visually hidden description the
// control points at), caps-lock (the status line), strength and strength-level
// (four bars addressed by index).
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { bindPasswordControl, bindPasswordToggle } from "../bindings/text-field-behavior";
import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import { inputModifierState, preventInputDefault } from "../kernel/input";
import type { AttrValue } from "../description";

export type PrimitivePasswordInputOptions = {
  /** Controlled value. Left out, the input keeps its own copy. */
  value?: string;
  defaultValue?: string;
  disabled?: boolean;
  /** Accessible name when the host has no separate label element. */
  label?: string;
  /** Whether the password starts readable. A host change after creation is
   * ignored: the toggle belongs to the user once the component exists. */
  visible?: boolean;
  /** Reports every value the field takes. */
  onChange?: (value: string) => void;
  /** Older name for `onChange`; folded by the kernel. */
  onValueChange?: (value: string) => void;
  /** Id prefix for the visually hidden hint that describes the input. */
  id?: string;
  /** Draws the strength meter under the field. */
  showStrength?: boolean;
  /**
   * The adapter's document-unique seed, used for the hint's id when the host
   * gave no `id`. It never reaches the DOM on its own.
   */
  idSeed?: string;
};

export type PrimitivePasswordInputState = {
  readonly value: string;
  /** Whether the characters are readable. */
  readonly shown: boolean;
  /** Whether the last key event reported Caps Lock on. */
  readonly capsLock: boolean;
};

export type PrimitivePasswordInputApi = {
  value(): string;
  /** Reports a value as the user typed it. */
  setValue(next: string): void;
  reveal(): void;
  hide(): void;
  toggleReveal(): void;
  /** The meter's score, 0..4. */
  strength(): number;
  /** Reads Caps Lock off a key event; a no-op for an event that cannot answer. */
  readCapsLock(event: unknown): void;
  setCapsLock(on: boolean): void;
};

/** The part state a render function receives. */
export type PasswordInputPartState = {
  readonly value: string;
  readonly empty: boolean;
  readonly shown: boolean;
  readonly disabled: boolean;
  readonly capsLock: boolean;
  readonly score: number;
  readonly hintId: string;
}

/**
 * How strong the text is, from 0 (nothing typed) to 4.
 *
 * The four criteria are the reference example's own: length, more length, both
 * cases, then a digit and a symbol together. It is a layout hint, not a security
 * audit — a host with a real policy still decides whether to accept the
 * password, and this number only says which of the four bars to fill.
 */
export function passwordStrengthOf(value: string): number {
  if (value === "") {
    return 0;
  }
  const criteria = [
    value.length >= 8,
    value.length >= 12,
    /[a-z]/u.test(value) && /[A-Z]/u.test(value),
    /\d/u.test(value) && /[^a-zA-Z\d]/u.test(value),
  ];
  const score = criteria.filter(Boolean).length;
  // Empty is the only zero: text the user typed always lights one bar, so the
  // meter never shows four empty bars on top of a filled field.
  return Math.max(1, score);
}

/** The hint's id: the host's prefix, or the adapter's seed, or a stable default. */
function hintIdOf(options: PrimitivePasswordInputOptions): string {
  const host = options.id ?? "";
  if (host !== "") {
    return `${host}-hint`;
  }
  const seed = options.idSeed ?? "";
  return seed === "" ? "password-input-hint" : `password-input-hint-${seed}`;
}

function partState(
  state: PrimitivePasswordInputState,
  options: PrimitivePasswordInputOptions,
): PasswordInputPartState {
  return {
    value: state.value,
    empty: state.value === "",
    shown: state.shown,
    disabled: options.disabled === true,
    capsLock: state.capsLock,
    score: passwordStrengthOf(state.value),
    hintId: hintIdOf(options),
  };
}

/** Reads and restores a target's string `value` without naming DOM classes. */
function targetStringValue(event: unknown): { target: { value: unknown }; text: string } | undefined {
  const target = (event as { target?: unknown } | null)?.target as { value?: unknown } | null;
  if (target === null || typeof target.value !== "string") {
    return undefined;
  }
  return { target: target as { value: unknown }, text: target.value };
}

export const passwordInputPrimitive = definePrimitive<
  PrimitivePasswordInputOptions,
  PrimitivePasswordInputState,
  PrimitivePasswordInputApi
>({
  name: "password-input",
  defaults: {
    defaultValue: "",
    disabled: false,
    label: "Password",
    visible: false,
    id: "",
    showStrength: true,
    idSeed: "",
  },
  options: {
    value: "string",
    defaultValue: "string",
    disabled: "boolean",
    label: "string",
    visible: "boolean",
    onChange: "callback",
    onValueChange: "callback",
    id: "id",
    showStrength: "boolean",
    idSeed: "id",
  },
  controlled: ["value"],
  aliasedAs: { onChange: ["onValueChange"] },
  state: (options) => ({
    value: options.value ?? options.defaultValue ?? "",
    // Creation-time: `sync` deliberately never writes it.
    shown: options.visible === true,
    capsLock: false,
  }),
  api: ({ get, set, options, emit }) => {
    const report = (next: string): void => {
      set({ value: next });
      emit("onChange", next);
    };
    const toggleReveal = (): void => {
      if (options().disabled === true) {
        return;
      }
      set({ shown: !get().shown });
    };
    return {
      value() {
        return get().value;
      },
      setValue(next) {
        report(next);
      },
      reveal() {
        if (!get().shown) {
          toggleReveal();
        }
      },
      hide() {
        if (get().shown) {
          toggleReveal();
        }
      },
      toggleReveal,
      strength() {
        return passwordStrengthOf(get().value);
      },
      readCapsLock(event) {
        const modifier = inputModifierState(event, "CapsLock");
        if (modifier === undefined) {
          return;
        }
        const on = modifier;
        if (on !== get().capsLock) {
          set({ capsLock: on });
        }
      },
      setCapsLock(on) {
        if (get().capsLock !== on) {
          set({ capsLock: on });
        }
      },
    };
  },
  slots: (_state, options): Record<
    string,
    SlotDefinition<
      PrimitivePasswordInputOptions,
      PrimitivePasswordInputState,
      PrimitivePasswordInputApi
    >
  > => ({
    root: {
      tag: "div",
      selects: (current, opts) => [
        current.shown,
        opts.disabled === true,
        current.value === "",
        current.capsLock,
        passwordStrengthOf(current.value),
      ],
      state: (current) => partState(current, options),
      attrs: (current): Record<string, AttrValue> => {
        const shown = current.shown;
        return {
          "data-slot": "password-input",
          "data-revealed": shown ? "" : undefined,
          "data-disabled": options.disabled === true ? "" : undefined,
          "data-state": current.value === "" ? "empty" : "filled",
          // The ported stylesheet hides the hint when this attribute is absent,
          // so the element below can stay in the tree: a live region a screen
          // reader already knows about announces its first message, where one
          // inserted on the keypress does not.
          "data-capslock": current.capsLock ? "" : undefined,
          "data-strength": passwordStrengthOf(current.value),
        };
      },
    },
    control: {
      tag: "input",
      selects: (current, opts) => [
        current.shown,
        current.value,
        opts.label,
        opts.id,
        opts.idSeed,
        opts.disabled === true,
        current.capsLock,
      ],
      state: (current) => partState(current, options),
      attrs: (current): Record<string, AttrValue> => {
        const shown = current.shown;
        return {
          type: shown ? "text" : "password",
          value: current.value,
          "aria-label": options.label || undefined,
          "aria-describedby": hintIdOf(options),
          "aria-disabled": options.disabled === true ? "true" : undefined,
          autocomplete: "current-password",
          disabled: options.disabled === true ? true : undefined,
          "data-disabled": options.disabled === true ? "" : undefined,
          "data-revealed": shown ? "" : undefined,
          "data-slot": "password-input-control",
          "data-capslock": current.capsLock ? "" : undefined,
        };
      },
      bind: bindPasswordControl,
      on: (_current, _options, ctx) => ({
        keydown: (event) => {
          ctx.api.readCapsLock(event);
        },
        keyup: (event) => {
          ctx.api.readCapsLock(event);
        },
        input: (event) => {
          const entry = targetStringValue(event);
          if (entry === undefined) {
            return;
          }
          ctx.api.setValue(entry.text);
          const live = ctx.api.value();
          if (entry.target.value !== live) {
            entry.target.value = live;
          }
        },
      }),
    },
    toggle: {
      tag: "button",
      selects: (current, opts) => [current.shown, opts.disabled === true],
      state: (current) => partState(current, options),
      attrs: (current): Record<string, AttrValue> => {
        const shown = current.shown;
        return {
          type: "button",
          "aria-label": shown ? "Hide password" : "Show password",
          "aria-pressed": shown ? "true" : "false",
          disabled: options.disabled === true ? true : undefined,
          tabindex: options.disabled === true ? "-1" : undefined,
          "data-action": "toggle-reveal",
          "data-slot": "password-input-toggle",
          "data-revealed": shown ? "" : undefined,
        };
      },
      bind: bindPasswordToggle,
      on: (_current, _options, ctx) => ({
        // Keep focus in the field: a toggle is not a navigation, and a user who
        // was typing should be able to keep typing.
        mousedown: (event) => {
          preventInputDefault(event);
        },
        click: (event) => {
          preventInputDefault(event);
          ctx.api.toggleReveal();
        },
      }),
    },
    hint: {
      tag: "span",
      selects: (current, opts) => [current.shown, opts.id, opts.idSeed],
      state: (current) => ({
        ...partState(current, options),
        text: current.shown
          ? "Password characters are visible."
          : "Password characters are hidden.",
      }),
      attrs: (): Record<string, AttrValue> => ({
        id: hintIdOf(options),
        "aria-live": "polite",
        "data-visually-hidden": "",
        "data-hint": "",
      }),
    },
    "caps-lock": {
      tag: "p",
      role: "status",
      selects: (current) => [current.capsLock],
      state: (current) => ({
        capsLock: current.capsLock,
        text: "Caps Lock is on.",
      }),
      attrs: (current): Record<string, AttrValue> => ({
        role: "status",
        // Always in the tree, hidden while the key is off: a stylesheet that
        // reveals it on `data-capslock` needs an element to reveal.
        hidden: current.capsLock ? undefined : true,
        "data-part": "caps-lock",
        "data-slot": "caps-lock",
        "data-capslock": current.capsLock ? "" : undefined,
      }),
    },
    strength: {
      tag: "div",
      when: () => options.showStrength !== false,
      selects: (current, opts) => [
        opts.showStrength !== false,
        passwordStrengthOf(current.value),
      ],
      state: (current) => ({
        score: passwordStrengthOf(current.value),
      }),
      attrs: (current): Record<string, AttrValue> => ({
        // Four bars are a picture of a number a screen reader cannot read; a
        // host that needs the value gets it from api.strength().
        "aria-hidden": "true",
        "data-part": "strength",
        "data-slot": "strength",
        "data-strength": passwordStrengthOf(current.value),
      }),
    },
    // One bar per level. `index` is 0-based; the attribute is the 1-based level
    // the stylesheet selects on.
    "strength-level": {
      tag: "div",
      when: (_current, _options, address) => {
        if (options.showStrength === false) {
          return false;
        }
        const level = address.index ?? 0;
        return level >= 0 && level < 4;
      },
      selects: (current, opts, address) => {
        const level = (address.index ?? 0) + 1;
        return [
          opts.showStrength !== false && level >= 1 && level <= 4,
          level <= passwordStrengthOf(current.value),
        ];
      },
      state: (current, _options, address) => ({
        level: (address.index ?? 0) + 1,
        on: (address.index ?? 0) + 1 <= passwordStrengthOf(current.value),
      }),
      attrs: (current, _options, address): Record<string, AttrValue> => {
        const level = (address.index ?? 0) + 1;
        return {
          "data-level": level,
          "data-on": level <= passwordStrengthOf(current.value) ? "" : undefined,
        };
      },
    },
  }),
  agent: {
    secret: true,
    actions: ["setValue", "reveal", "hide", "toggleReveal"],
  },
});
