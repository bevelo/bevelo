// A textarea: the input component's contract around a multi-line control. The
// clear button's accessible name is a prop (`clearLabel`) rather than a fixed
// English word, so a host can translate its own copy.
//
// Two things are different in the DOM and therefore in the code. Its value is a
// property, not an attribute (the element's text content is only the *default*
// value), so the value is written in mount and from the sync effect, never
// rendered as a child — writing text into a live textarea would move the caret.
// And its height can be a function of its content, which is a measurement, so it
// happens in mount and after an input event, never inside `view`.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import type { Description } from "../render";

export const TEXTAREA_RESIZE = ["none", "vertical", "horizontal", "both"] as const;

export type TextareaResize = (typeof TEXTAREA_RESIZE)[number];

export const textarea = defineComponent({
  name: "textarea",
  props: {
    /** Controlled value. When left out, the textarea keeps its own copy. */
    value: prop.data<string>(),
    defaultValue: prop.text(""),
    rows: prop.number(2),
    /** 0 leaves the browser's own width in charge. */
    cols: prop.number(0),
    resize: prop.choice(TEXTAREA_RESIZE, "vertical"),
    /** 0 means no limit, as in HTML. */
    maxLength: prop.number(0),
    showCount: prop.boolean(false),
    autoResize: prop.boolean(false),
    placeholder: prop.text(""),
    disabled: prop.boolean(false),
    readOnly: prop.boolean(false),
    required: prop.boolean(false),
    invalid: prop.boolean(false),
    /** The value is known-good: the reference's data-valid state. Invalid wins
     * if both are set. */
    valid: prop.boolean(false),
    name: prop.text(""),
    label: prop.text(""),
    autocomplete: prop.text(""),
    inputMode: prop.text(""),
    id: prop.text(""),
    describedBy: prop.text(""),
    clearable: prop.boolean(false),
    /** Accessible name of the clear button. */
    clearLabel: prop.text("Clear"),
    onChange: prop.fn<(value: string) => void>().aliasedAs("onValueChange"),
    onEnter: prop.fn<(value: string) => void>(),
    onClear: prop.fn<() => void>(),
  },
  setup({ props, scope, signal }) {
    let control: HTMLTextAreaElement | undefined;

    const internal = signal(props.peek().value ?? props.peek().defaultValue);

    const readValue = (): string => props.peek().value ?? internal.peek();

    const report = (next: string): void => {
      const p = props.peek();
      if (p.value === undefined) {
        internal.set(next);
      }
      p.onChange?.(next);
    };

    /** Fits the control to its content. A measurement, so not in `view`. */
    const fit = (): void => {
      if (!control) {
        return;
      }
      control.style.height = "auto";
      control.style.height = `${control.scrollHeight}px`;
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

    /** Writes the value into the DOM only when it differs: see `input`. */
    const syncDom = (): void => {
      if (control && control.value !== readValue()) {
        control.value = readValue();
      }
    };

    // State -> DOM, only when it differs: see `input`.
    scope.effect(() => {
      const p = props();
      const next = p.value ?? internal();
      if (!control) {
        return;
      }
      const changed = control.value !== next;
      if (changed) {
        control.value = next;
      }
      // Grow and shrink with the value, including a clear or a controlled
      // update, not only for keys the user pressed.
      if (p.autoResize && changed) {
        fit();
      }
    });

    // `resize` is a CSS property with no attribute equivalent, and the
    // description cannot carry style objects, so it is written to the style the
    // same way auto-height is.
    scope.effect(() => {
      const next = props().resize;
      if (control && control.style.resize !== next) {
        control.style.resize = next;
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
        control =
          element instanceof HTMLTextAreaElement
            ? element
            : (element.querySelector("textarea") ?? undefined);
        if (control) {
          control.value = readValue();
          control.style.resize = props.peek().resize;
          if (props.peek().autoResize) {
            fit();
          }
        }
        return () => {
          control = undefined;
        };
      },
      view() {
        const p = props();
        const value = p.value ?? internal();
        const empty = value === "";
        const count = value.length;
        const over = p.maxLength > 0 && count > p.maxLength;
        const controlDescription: Description = {
          tag: "textarea",
          attrs: {
            "data-slot": "textarea",
            rows: p.rows,
            cols: p.cols > 0 ? p.cols : undefined,
            maxlength: p.maxLength > 0 ? p.maxLength : undefined,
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
            "data-state": empty ? "empty" : "filled",
            "data-disabled": p.disabled ? "" : undefined,
            "data-invalid": p.invalid ? "" : undefined,
            "data-valid": p.valid && !p.invalid ? "" : undefined,
            "data-readonly": p.readOnly ? "" : undefined,
            "data-required": p.required ? "" : undefined,
            "data-resize": p.resize,
            "data-autoresize": p.autoResize ? "" : undefined,
          },
          on: {
            input: (event) => {
              if (!(event.target instanceof HTMLTextAreaElement)) {
                return;
              }
              report(event.target.value);
              // A controlled textarea whose host did not accept the change
              // snaps back before the rejected character is painted.
              syncDom();
              // The DOM already holds the typed text, so the sync effect sees no
              // difference and would not fit the box; do it here instead.
              if (props.peek().autoResize) {
                fit();
              }
            },
            keydown: (event) => {
              if (!(event instanceof KeyboardEvent)) {
                return;
              }
              const current = props.peek();
              if (event.key === "Enter") {
                current.onEnter?.(readValue());
                // No preventDefault: a textarea's newline is the user's.
                return;
              }
              if (event.key === "Escape" && current.clearable) {
                event.preventDefault();
                clear();
              }
            },
          },
        };

        const counter: Description | null = p.showCount
          ? {
              tag: "span",
              attrs: {
                "aria-live": "polite",
                "data-count": "",
                "data-over": over ? "" : undefined,
              },
              children: [p.maxLength > 0 ? `${count} / ${p.maxLength}` : String(count)],
            }
          : null;

        const clearButton: Description | null =
          p.clearable && !empty
            ? {
                tag: "button",
                attrs: {
                  type: "button",
                  // An empty override would leave the control unnamed; the
                  // default word is a better fallback than no name at all.
                  "aria-label": p.clearLabel || "Clear",
                  "data-clear": "",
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

        // The wrapper is the root for every textarea, exactly as it is for the
        // input: `clearable` and `showCount` then decide whether a child exists
        // rather than what the root tag is, so turning either on after creation
        // patches this tree instead of asking for a new root (which the runtime
        // refuses, and which would replace a focused element).
        return {
          tag: "div",
          attrs: {
            "data-part": "textarea-wrapper",
            "data-state": empty ? "empty" : "filled",
            "data-disabled": p.disabled ? "" : undefined,
            "data-invalid": p.invalid ? "" : undefined,
            "data-valid": p.valid && !p.invalid ? "" : undefined,
            "data-count": p.showCount ? "" : undefined,
            "data-clearable": p.clearable ? "" : undefined,
          },
          children: [controlDescription, counter, clearButton],
        };
      },
    };
  },
});
