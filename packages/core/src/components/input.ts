// A text input.
//
// The browser already owns typing, selection and the form value; this component
// adds only the contract around it — mirrored attributes, the ARIA a host would
// otherwise repeat, and the two extras the kit promises: Escape-to-clear and
// Enter-as-a-callback.
//
// The value is a controlled prop when the host passes one, and the input keeps
// its own copy when it does not. Either way the DOM is written only when it
// differs from that value, so the caret never jumps.
//
// The root is a wrapper div and the control is the input inside it. An input
// cannot contain the clear button, and the runtime refuses a view whose root tag
// changes, so the wrapper cannot be a decision taken from `clearable` at
// creation: a host that turns the prop on afterwards would otherwise ask for a
// different root. The wrapper is therefore always the root, and `clearable`
// only decides whether the button is rendered inside it — which is what makes
// the prop work at any time. The control is found with a query, never by tag.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import type { Description } from "../render";

export const INPUT_TYPES = ["text", "email", "password", "search", "tel", "url"] as const;

export type InputType = (typeof INPUT_TYPES)[number];

export const input = defineComponent({
  name: "input",
  props: {
    /** Controlled value. When left out, the input keeps its own copy. */
    value: prop.data<string>(),
    /** Starting value when uncontrolled. */
    defaultValue: prop.text(""),
    type: prop.choice(INPUT_TYPES, "text"),
    placeholder: prop.text(""),
    disabled: prop.boolean(false),
    readOnly: prop.boolean(false),
    required: prop.boolean(false),
    invalid: prop.boolean(false),
    /** The value is known-good: the reference's data-valid state. Invalid wins
     * if both are set. */
    valid: prop.boolean(false),
    name: prop.text(""),
    /** Accessible name when the host has no separate label element. */
    label: prop.text(""),
    autocomplete: prop.text(""),
    inputMode: prop.text(""),
    /** Id and description ids, so a `field` can wire its own label and hint. */
    id: prop.text(""),
    describedBy: prop.text(""),
    /** Adds a clear button (and Escape-to-clear) while the value is not empty. */
    clearable: prop.boolean(false),
    onChange: prop.fn<(value: string) => void>().aliasedAs("onValueChange"),
    onEnter: prop.fn<(value: string) => void>(),
    onClear: prop.fn<() => void>(),
  },
  setup({ props, scope, signal }) {
    let control: HTMLInputElement | undefined;

    const internal = signal(props.peek().value ?? props.peek().defaultValue);

    /** The value in effect: the host's when controlled, ours otherwise. */
    const readValue = (): string => props.peek().value ?? internal.peek();

    const report = (next: string): void => {
      const p = props.peek();
      if (p.value === undefined) {
        internal.set(next);
      }
      p.onChange?.(next);
    };

    const clear = (): void => {
      const p = props.peek();
      if (p.disabled || p.readOnly || readValue() === "") {
        return;
      }
      report("");
      p.onClear?.();
      control?.focus();
    };

    /** Writes the value into the DOM only when it differs, so the caret never
     * jumps for a write that would change nothing. */
    const syncDom = (): void => {
      if (control && control.value !== readValue()) {
        control.value = readValue();
      }
    };

    // State -> DOM, never DOM -> state: on the input event the state already
    // matches what the browser typed, so this effect writes nothing and the
    // caret stays where the browser put it. It only corrects the DOM when the
    // value changed somewhere else (a controlled update, or a clear).
    scope.effect(() => {
      const p = props();
      const next = p.value ?? internal();
      if (control && control.value !== next) {
        control.value = next;
      }
    });

    return {
      api: {
        value(): string {
          return readValue();
        },
        clear,
        focus() {
          control?.focus();
        },
      },
      mount(element) {
        // The root is the wrapper; the control is always the input inside it.
        control = element.querySelector("input") ?? undefined;
        if (control) {
          control.value = readValue();
        }
        return () => {
          control = undefined;
        };
      },
      view() {
        const p = props();
        const value = p.value ?? internal();
        const empty = value === "";
        const controlDescription: Description = {
          tag: "input",
          attrs: {
            type: p.type,
            value,
            placeholder: p.placeholder || undefined,
            disabled: p.disabled ? true : undefined,
            readonly: p.readOnly ? true : undefined,
            required: p.required ? true : undefined,
            name: p.name || undefined,
            id: p.id || undefined,
            autocomplete: p.autocomplete || undefined,
            inputmode: p.inputMode || undefined,
            "aria-label": p.label || undefined,
            "aria-invalid": p.invalid ? "true" : undefined,
            "aria-describedby": p.describedBy || undefined,
            "data-slot": "input",
            "data-state": empty ? "empty" : "filled",
            "data-disabled": p.disabled ? "" : undefined,
            "data-invalid": p.invalid ? "" : undefined,
            "data-valid": p.valid && !p.invalid ? "" : undefined,
            "data-readonly": p.readOnly ? "" : undefined,
            "data-required": p.required ? "" : undefined,
            "data-clearable": p.clearable ? "" : undefined,
          },
          on: {
            input: (event) => {
              if (!(event.target instanceof HTMLInputElement)) {
                return;
              }
              report(event.target.value);
              // A controlled input whose host did not accept the change snaps
              // back here, before anything paints the rejected character.
              syncDom();
            },
            keydown: (event) => {
              if (!(event instanceof KeyboardEvent)) {
                return;
              }
              const current = props.peek();
              if (event.key === "Enter") {
                current.onEnter?.(readValue());
                return;
              }
              if (event.key === "Escape" && current.clearable) {
                event.preventDefault();
                clear();
              }
            },
          },
        };

        const clearButton: Description | null =
          p.clearable && !empty
            ? {
                tag: "button",
                attrs: {
                  type: "button",
                  "aria-label": "Clear",
                  "data-clear": "",
                  "data-slot": "input-clear",
                  disabled: p.disabled || p.readOnly ? true : undefined,
                },
                on: {
                  click: (event) => {
                    event.preventDefault();
                    clear();
                  },
                },
                children: [
                  {
                    tag: "span",
                    attrs: { "aria-hidden": "true", "data-clear-icon": "" },
                    children: ["\u00d7"],
                  },
                ],
              }
            : null;

        // The wrapper is the root for every input; `clearable` decides only
        // whether the button child exists, so toggling it patches this tree
        // instead of asking for a new root tag.
        return {
          tag: "div",
          attrs: {
            "data-part": "input-wrapper",
            // The wrapper groups the control with its clear button, which is the
            // reference's input-group (its clear button alone is input-clear).
            "data-slot": "input-group",
            "data-state": empty ? "empty" : "filled",
            "data-disabled": p.disabled ? "" : undefined,
            "data-invalid": p.invalid ? "" : undefined,
            "data-valid": p.valid && !p.invalid ? "" : undefined,
            "data-clearable": p.clearable ? "" : undefined,
          },
          children: [controlDescription, clearButton],
        };
      },
    };
  },
});
