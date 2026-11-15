// A password field with a reveal toggle.
//
// The control is a plain input like the kit's text input, with one extra fact:
// whether the characters are readable. That fact lives in a signal, because it
// changes the input's type, the button's label and its aria-pressed together.
//
// Toggling the type is the one DOM operation that can cost a user their place:
// assigning input.type can clear the selection and, in some browsers, drop
// focus. So the selection and focus are captured before the switch and put back
// after it — synchronously, in the handler, and again after the render that
// follows, because the render also writes the type attribute.

import { defineComponent, prop } from "../component";
import { isFocused } from "../platform";

/** Ids are only for wiring aria-describedby; a counter is enough and keeps the
 * rendered tree deterministic (no randomness, no clock).
 *
 * A host that renders the same tree on the server and then hydrates it should
 * pass `id` for a stable id in server-rendered output. Without it the counter is
 * the only source, and a server render and the hydration that follows it need
 * not agree on the value. Two instances that share an id are a host error — ids
 * must be unique in a document. */
let instanceCount = 0;

export const passwordInput = defineComponent({
  name: "password-input",
  props: {
    /** Controlled value. When left out, the input keeps its own copy. */
    value: prop.data<string>(),
    defaultValue: prop.text(""),
    disabled: prop.boolean(false),
    /** Accessible name when the host has no separate label element. */
    label: prop.text("Password"),
    /** Whether the password starts readable. A host change after creation is
     * ignored: the toggle belongs to the user once the component exists. */
    visible: prop.boolean(false),
    onChange: prop.fn<(value: string) => void>().aliasedAs("onValueChange"),
    /** Id prefix for the visually hidden hint that describes the input. Pass
     * `id` for a stable id in server-rendered output; it is generated from a
     * counter when absent. Rendering two instances with the same id is a host
     * error — ids must be unique in a document. */
    id: prop.text(""),
  },
  setup({ props, scope, signal }) {
    let control: HTMLInputElement | undefined;
    // Allocated on first use, so a host-supplied id consumes no counter value.
    let generatedHintId: string | undefined;
    const hintId = (): string => {
      const hostId = props.peek().id;
      if (hostId !== "") return hostId + "-hint";
      return (generatedHintId ??= `password-input-hint-${(instanceCount += 1)}`);
    };

    const internal = signal(props.peek().value ?? props.peek().defaultValue);
    const revealed = signal(props.peek().visible);

    /** The value in effect: the host's when controlled, ours otherwise. */
    const readValue = (): string => props.peek().value ?? internal.peek();

    const report = (next: string): void => {
      const p = props.peek();
      if (p.value === undefined) {
        internal.set(next);
      }
      p.onChange?.(next);
    };

    const isEditable = (): boolean => !props.peek().disabled;

    /** Captures caret and focus, then swaps the input type. */
    const applyType = (): void => {
      if (!control) {
        return;
      }
      const focused = isFocused(control);
      const start = control.selectionStart;
      const end = control.selectionEnd;
      const type = revealed.peek() ? "text" : "password";
      if (control.type !== type) {
        control.type = type;
      }
      if (focused) {
        control.focus();
        if (start !== null) {
          control.setSelectionRange(start, end ?? start);
        }
      }
    };

    const toggleReveal = (): void => {
      if (props.peek().disabled) {
        return;
      }
      revealed.set(!revealed.peek());
      applyType();
      // The button is not the control: keep the caret in the password field.
      if (control && isFocused(control)) {
        control.focus();
      }
    };

    /** State -> DOM, only when the text actually differs. */
    scope.effect(() => {
      const p = props();
      const next = p.value ?? internal();
      if (control && control.value !== next) {
        control.value = next;
      }
    });

    // The render writes the type attribute; this makes sure the selection is
    // restored after that patch as well as synchronously in the handler.
    scope.effect(() => {
      revealed();
      props();
      applyType();
    });

    return {
      api: {
        value(): string {
          return readValue();
        },
        reveal() {
          if (!revealed.peek()) {
            toggleReveal();
          }
        },
        hide() {
          if (revealed.peek()) {
            toggleReveal();
          }
        },
        toggleReveal,
        get revealed(): boolean {
          return revealed();
        },
        focus() {
          control?.focus();
        },
      },
      mount(element) {
        control = element.querySelector("input") ?? undefined;
        if (control) {
          control.value = readValue();
          control.type = revealed.peek() ? "text" : "password";
        }
        return () => {
          control = undefined;
        };
      },
      view() {
        const p = props();
        const value = p.value ?? internal();
        const shown = revealed();
        const empty = value === "";
        const hint = hintId();
        return {
          tag: "div",
          attrs: {
            "data-slot": "password-input",
            "data-revealed": shown ? "" : undefined,
            "data-disabled": p.disabled ? "" : undefined,
            "data-state": empty ? "empty" : "filled",
          },
          children: [
            {
              tag: "input",
              attrs: {
                type: shown ? "text" : "password",
                value,
                "aria-label": p.label || undefined,
                "aria-describedby": hint,
                "aria-disabled": p.disabled ? "true" : undefined,
                autocomplete: "current-password",
                disabled: p.disabled ? true : undefined,
                "data-disabled": p.disabled ? "" : undefined,
                "data-revealed": shown ? "" : undefined,
                "data-slot": "password-input-control",
              },
              on: {
                input: (event) => {
                  if (!(event.target instanceof HTMLInputElement) || !isEditable()) {
                    return;
                  }
                  report(event.target.value);
                  // A controlled input that refuses the change snaps back before
                  // the rejected character is painted.
                  if (control && control.value !== readValue()) {
                    control.value = readValue();
                  }
                },
              },
            },
            {
              tag: "button",
              attrs: {
                type: "button",
                "aria-label": shown ? "Hide password" : "Show password",
                "aria-pressed": shown ? "true" : "false",
                disabled: p.disabled ? true : undefined,
                tabindex: p.disabled ? "-1" : undefined,
                "data-action": "toggle-reveal",
                "data-slot": "password-input-toggle",
                "data-revealed": shown ? "" : undefined,
              },
              on: {
                // Keep focus in the field: a toggle is not a navigation, and a
                // user who was typing should be able to keep typing.
                mousedown: (event) => {
                  event.preventDefault();
                },
                click: (event) => {
                  event.preventDefault();
                  toggleReveal();
                },
              },
              children: [shown ? "Hide" : "Show"],
            },
            {
              tag: "span",
              attrs: {
                id: hint,
                "aria-live": "polite",
                "data-visually-hidden": "",
                "data-hint": "",
              },
              children: [
                shown ? "Password characters are visible." : "Password characters are hidden.",
              ],
            },
          ],
        };
      },
    };
  },
});
